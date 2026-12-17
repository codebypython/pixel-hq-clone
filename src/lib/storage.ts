import { validatePixelGrid } from './pixel-sprites';
import { createDefaultState } from './sample-data';
import type {
  AgentPet,
  AmbientChannels,
  BackupPayloadV1,
  CustomFigure,
  ExamItem,
  MarkdownNote,
  MetroLine,
  PetSpecies,
  PixelHQState,
  PomodoroState,
  SpaceFloor,
  StudyTask,
  YouTubeTrack,
} from './types';

export const STORAGE_KEY = 'pixel-hq-clone:v1';

const MAX_BACKUP_BYTES = 2 * 1024 * 1024;
const MAX_TEXT_LENGTH = 16_384;
const MAX_NOTE_LENGTH = 512 * 1024;
const MAX_ID_LENGTH = 256;
const MAX_URL_LENGTH = 2_048;

const SPECIES = [
  'claude',
  'codex',
  'opencode',
  'antigravity',
  'hermes',
  'pi',
] as const satisfies readonly PetSpecies[];

const PET_STATUSES = [
  'working',
  'needs-you',
  'shipped',
  'idle',
  'snooze',
  'alarm',
] as const;

const THEMES = ['mocha', 'light', 'nord', 'gruvbox'] as const;
const TABS = ['desk', 'study', 'it', 'git', 'studio'] as const;
const TASK_STATUSES = ['todo', 'doing', 'review', 'done'] as const;
const PRIORITIES = ['low', 'medium', 'high'] as const;
const TIMER_MODES = ['focus', 'short-break', 'long-break'] as const;
const CHIPTUNE_PRESETS = ['lofi-8bit', 'cyber-sprint', 'night-study'] as const;

type JsonObject = Record<string, unknown>;
type Decoder<T> = (value: unknown, path: string) => T;
type BackupResult =
  | { ok: true; state: PixelHQState }
  | { ok: false; error: string };

class ValidationError extends Error {
  constructor(path: string, reason: string) {
    super(`${path}: ${reason}`);
    this.name = 'ValidationError';
  }
}

function fail(path: string, reason: string): never {
  throw new ValidationError(path, reason);
}

function hasOwn(object: JsonObject, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function objectValue(value: unknown, path: string): JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return fail(path, 'Expected an object.');
  }

  return value as JsonObject;
}

function required<T>(
  object: JsonObject,
  key: string,
  path: string,
  decode: Decoder<T>,
): T {
  const fieldPath = `${path}.${key}`;

  if (!hasOwn(object, key)) {
    return fail(fieldPath, 'Missing required field.');
  }

  return decode(object[key], fieldPath);
}

/** Defaults apply only to omitted fields, never to malformed values. */
function optional<T>(
  object: JsonObject,
  key: string,
  path: string,
  decode: Decoder<T>,
  fallback: T,
): T {
  return hasOwn(object, key)
    ? decode(object[key], `${path}.${key}`)
    : fallback;
}

function booleanValue(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') {
    return fail(path, 'Expected a boolean.');
  }

  return value;
}

function numberBetween(min: number, max: number): Decoder<number> {
  return (value, path) => {
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < min ||
      value > max
    ) {
      return fail(path, `Expected a finite number between ${min} and ${max}.`);
    }

    return value;
  };
}

function integerBetween(
  min: number,
  max: number = Number.MAX_SAFE_INTEGER,
): Decoder<number> {
  const decodeNumber = numberBetween(min, max);

  return (value, path) => {
    const result = decodeNumber(value, path);

    if (!Number.isSafeInteger(result)) {
      return fail(path, 'Expected a safe integer.');
    }

    return result;
  };
}

const nonNegativeInteger = integerBetween(0);
const percentage = numberBetween(0, 100);
const volume = numberBetween(0, 1);

function enumValue<T extends string>(values: readonly T[]): Decoder<T> {
  return (value, path) => {
    if (typeof value !== 'string' || !values.some((item) => item === value)) {
      return fail(path, `Expected one of: ${values.join(', ')}.`);
    }

    return value as T;
  };
}

/** Preserve Markdown whitespace while removing unsafe control characters. */
function cleanString(
  value: unknown,
  path: string,
  maxLength: number,
  multiline: boolean,
): string {
  if (typeof value !== 'string') {
    return fail(path, 'Expected a string.');
  }

  if (value.length > maxLength) {
    return fail(path, `String exceeds ${maxLength} characters.`);
  }

  const normalized = value.replace(/\r\n?/g, '\n');
  let result = '';

  for (const character of normalized) {
    const code = character.codePointAt(0) ?? 0;

    if (code === 9 || code === 10) {
      result += multiline ? character : ' ';
      continue;
    }

    if (
      code < 32 ||
      (code >= 127 && code <= 159) ||
      (code >= 0x202a && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069) ||
      code === 0xfeff
    ) {
      continue;
    }

    result += character;
  }

  return multiline ? result : result.trim();
}

function text(value: unknown, path: string): string {
  return cleanString(value, path, MAX_TEXT_LENGTH, false);
}

function nonEmptyText(value: unknown, path: string): string {
  const result = text(value, path);

  if (!result) {
    return fail(path, 'Expected a non-empty string.');
  }

  return result;
}

function markdown(value: unknown, path: string): string {
  return cleanString(value, path, MAX_NOTE_LENGTH, true);
}

function identifier(value: unknown, path: string): string {
  const result = cleanString(value, path, MAX_ID_LENGTH, false);

  if (
    !result ||
    result === '__proto__' ||
    result === 'constructor' ||
    result === 'prototype'
  ) {
    return fail(path, 'Invalid identifier.');
  }

  return result;
}

function nullableIdentifier(value: unknown, path: string): string | null {
  return value === null ? null : identifier(value, path);
}

function calendarDate(value: unknown, path: string): string {
  const result = nonEmptyText(value, path);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(result)) {
    return fail(path, 'Expected a date in YYYY-MM-DD format.');
  }

  const timestamp = Date.parse(`${result}T00:00:00.000Z`);

  if (
    !Number.isFinite(timestamp) ||
    new Date(timestamp).toISOString().slice(0, 10) !== result
  ) {
    return fail(path, 'Invalid calendar date.');
  }

  return result;
}

function timestamp(value: unknown, path: string): string {
  const result = nonEmptyText(value, path);

  if (
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(result) ||
    !Number.isFinite(Date.parse(result))
  ) {
    return fail(path, 'Expected an ISO 8601 timestamp with a time zone.');
  }

  calendarDate(result.slice(0, 10), path);
  return result;
}

function arrayOf<T>(decode: Decoder<T>): Decoder<T[]> {
  return (value, path) => {
    if (!Array.isArray(value)) {
      return fail(path, 'Expected an array.');
    }

    const items: T[] = [];

    for (let index = 0; index < value.length; index += 1) {
      const item: unknown = value[index];
      items.push(decode(item, `${path}[${index}]`));
    }

    return items;
  };
}

function entities<T extends { id: string }>(decode: Decoder<T>): Decoder<T[]> {
  const decodeArray = arrayOf(decode);

  return (value, path) => {
    const items = decodeArray(value, path);
    const ids = new Set<string>();

    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];

      if (!item || ids.has(item.id)) {
        return fail(`${path}[${index}].id`, 'Duplicate identifier.');
      }

      ids.add(item.id);
    }

    return items;
  };
}

function decodeMetroLine(value: unknown, path: string): MetroLine {
  const item = objectValue(value, path);

  return {
    id: required(item, 'id', path, identifier),
    name: required(item, 'name', path, nonEmptyText),
    isOnline: required(item, 'isOnline', path, booleanValue),
  };
}

function decodeSpace(value: unknown, path: string): SpaceFloor {
  const item = objectValue(value, path);

  return {
    id: required(item, 'id', path, identifier),
    name: required(item, 'name', path, nonEmptyText),
    lineId: required(item, 'lineId', path, identifier),
    activeBranch: required(item, 'activeBranch', path, text),
  };
}

function decodePet(value: unknown, path: string): AgentPet {
  const item = objectValue(value, path);

  const pet: AgentPet = {
    id: required(item, 'id', path, identifier),
    name: required(item, 'name', path, nonEmptyText),
    roleTitle: required(item, 'roleTitle', path, text),
    species: required(item, 'species', path, enumValue(SPECIES)),
    spaceId: required(item, 'spaceId', path, identifier),
    row: required(item, 'row', path, nonNegativeInteger),
    col: required(item, 'col', path, nonNegativeInteger),
    status: required(item, 'status', path, enumValue(PET_STATUSES)),
    hp: required(item, 'hp', path, percentage),
    sp: required(item, 'sp', path, percentage),
    model: required(item, 'model', path, text),
    branch: required(item, 'branch', path, text),
    activeFile: required(item, 'activeFile', path, text),
    worktreePath: required(item, 'worktreePath', path, text),
    subAgents: required(item, 'subAgents', path, nonNegativeInteger),
    helperBots: required(item, 'helperBots', path, nonNegativeInteger),
    shippedCount: required(item, 'shippedCount', path, nonNegativeInteger),
    lastActiveAt: required(item, 'lastActiveAt', path, nonNegativeInteger),
  };

  if (hasOwn(item, 'customFigureId') && item.customFigureId !== undefined) {
    pet.customFigureId = required(item, 'customFigureId', path, identifier);
  }

  return pet;
}

function decodeTask(value: unknown, path: string): StudyTask {
  const item = objectValue(value, path);

  return {
    id: required(item, 'id', path, identifier),
    title: required(item, 'title', path, nonEmptyText),
    course: required(item, 'course', path, nonEmptyText),
    status: required(item, 'status', path, enumValue(TASK_STATUSES)),
    priority: required(item, 'priority', path, enumValue(PRIORITIES)),
    dueDate: required(item, 'dueDate', path, calendarDate),
    pomodorosDone: required(item, 'pomodorosDone', path, nonNegativeInteger),
  };
}

function decodeExam(value: unknown, path: string): ExamItem {
  const item = objectValue(value, path);

  return {
    id: required(item, 'id', path, identifier),
    course: required(item, 'course', path, nonEmptyText),
    examDate: required(item, 'examDate', path, calendarDate),
    room: required(item, 'room', path, text),
    note: required(item, 'note', path, text),
  };
}

function decodeNote(value: unknown, path: string): MarkdownNote {
  const item = objectValue(value, path);

  return {
    id: required(item, 'id', path, identifier),
    title: required(item, 'title', path, nonEmptyText),
    folder: required(item, 'folder', path, text),
    content: required(item, 'content', path, markdown),
    updatedAt: required(item, 'updatedAt', path, timestamp),
  };
}

function decodeFigure(value: unknown, path: string): CustomFigure {
  const item = objectValue(value, path);
  const grid = item.grid;

  if (!hasOwn(item, 'grid') || !validatePixelGrid(grid)) {
    return fail(`${path}.grid`, 'Expected a valid 16 × 16 pixel grid.');
  }

  return {
    id: required(item, 'id', path, identifier),
    name: required(item, 'name', path, nonEmptyText),
    species: required(item, 'species', path, enumValue(SPECIES)),
    grid: grid.map((row) => [...row]),
    updatedAt: required(item, 'updatedAt', path, timestamp),
  };
}

function decodeYouTubeUrl(value: unknown, path: string): URL {
  const source = cleanString(value, path, MAX_URL_LENGTH, false);
  let url: URL;

  try {
    url = new URL(source);
  } catch {
    return fail(path, 'Invalid YouTube URL.');
  }

  if (
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== ''
  ) {
    return fail(path, 'Expected a secure YouTube URL without credentials.');
  }

  return url;
}

function videoIdFromUrl(url: URL, path: string): string {
  let videoId: string | null = null;

  if (url.hostname === 'youtu.be') {
    videoId = /^\/([A-Za-z0-9_-]{11})\/?$/.exec(url.pathname)?.[1] ?? null;
  } else if (
    url.hostname === 'www.youtube.com' ||
    url.hostname === 'youtube.com' ||
    url.hostname === 'm.youtube.com' ||
    url.hostname === 'music.youtube.com'
  ) {
    if (url.pathname === '/watch') {
      videoId = url.searchParams.get('v');
    } else {
      videoId = /^\/(?:embed|live|shorts)\/([A-Za-z0-9_-]{11})\/?$/
        .exec(url.pathname)?.[1] ?? null;
    }
  } else if (
    url.hostname === 'www.youtube-nocookie.com' ||
    url.hostname === 'youtube-nocookie.com'
  ) {
    videoId = /^\/embed\/([A-Za-z0-9_-]{11})\/?$/
      .exec(url.pathname)?.[1] ?? null;
  }

  if (!videoId || !/^[A-Za-z0-9_-]{11}$/.test(videoId)) {
    return fail(path, 'Expected a supported YouTube video URL.');
  }

  return videoId;
}

function decodeTrack(value: unknown, path: string): YouTubeTrack {
  const item = objectValue(value, path);
  const url = required(item, 'url', path, decodeYouTubeUrl);
  const embed = required(item, 'embedUrl', path, decodeYouTubeUrl);
  const videoId = videoIdFromUrl(url, `${path}.url`);

  if (
    (embed.hostname !== 'www.youtube-nocookie.com' &&
      embed.hostname !== 'youtube-nocookie.com') ||
    embed.pathname !== `/embed/${videoId}`
  ) {
    return fail(
      `${path}.embedUrl`,
      'Expected a matching youtube-nocookie.com embed URL.',
    );
  }

  // Rebuild trusted URLs instead of persisting arbitrary iframe parameters.
  const track: YouTubeTrack = {
    id: required(item, 'id', path, identifier),
    title: required(item, 'title', path, nonEmptyText),
    url: `https://www.youtube.com/watch?v=${videoId}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
  };

  if (hasOwn(item, 'channel')) {
    track.channel = required(item, 'channel', path, text);
  }

  return track;
}

function decodePomodoro(
  value: unknown,
  path: string,
  defaults: PomodoroState,
): PomodoroState {
  const item = objectValue(value, path);

  return {
    mode: required(item, 'mode', path, enumValue(TIMER_MODES)),
    focusMinutes: required(item, 'focusMinutes', path, integerBetween(1, 1440)),
    breakMinutes: required(item, 'breakMinutes', path, integerBetween(1, 1440)),
    remainingSeconds: required(
      item,
      'remainingSeconds',
      path,
      integerBetween(0, 86_400),
    ),
    running: required(item, 'running', path, booleanValue),
    linkedSpaceId: optional(
      item,
      'linkedSpaceId',
      path,
      identifier,
      defaults.linkedSpaceId,
    ),
    completedSessions: optional(
      item,
      'completedSessions',
      path,
      nonNegativeInteger,
      defaults.completedSessions,
    ),
    xp: optional(item, 'xp', path, nonNegativeInteger, defaults.xp),
    syncMusic: optional(item, 'syncMusic', path, booleanValue, defaults.syncMusic),
  };
}

function decodeAmbientChannels(
  value: unknown,
  path: string,
  defaults: AmbientChannels,
): AmbientChannels {
  const item = objectValue(value, path);

  return {
    rain: optional(item, 'rain', path, volume, defaults.rain),
    cafe: optional(item, 'cafe', path, volume, defaults.cafe),
    ocean: optional(item, 'ocean', path, volume, defaults.ocean),
    brown: optional(item, 'brown', path, volume, defaults.brown),
    keystrokes: optional(item, 'keystrokes', path, volume, defaults.keystrokes),
  };
}

/** Validate foreign keys after all independently decoded collections exist. */
function validateReferences(state: PixelHQState, path: string): void {
  const lineIds = new Set(state.metroLines.map((line) => line.id));
  const spaceIds = new Set(state.spaces.map((space) => space.id));
  const petIds = new Set(state.pets.map((pet) => pet.id));
  const figureIds = new Set(state.customFigures.map((figure) => figure.id));

  if (!spaceIds.has(state.activeSpaceId)) {
    fail(`${path}.activeSpaceId`, 'Unknown space identifier.');
  }

  if (state.selectedPetId !== null && !petIds.has(state.selectedPetId)) {
    fail(`${path}.selectedPetId`, 'Unknown pet identifier.');
  }

  if (!spaceIds.has(state.pomodoro.linkedSpaceId)) {
    fail(`${path}.pomodoro.linkedSpaceId`, 'Unknown linked space.');
  }

  state.spaces.forEach((space, index) => {
    if (!lineIds.has(space.lineId)) {
      fail(`${path}.spaces[${index}].lineId`, 'Unknown metro line.');
    }
  });

  state.pets.forEach((pet, index) => {
    if (!spaceIds.has(pet.spaceId)) {
      fail(`${path}.pets[${index}].spaceId`, 'Unknown space identifier.');
    }

    if (pet.customFigureId !== undefined && !figureIds.has(pet.customFigureId)) {
      fail(`${path}.pets[${index}].customFigureId`, 'Unknown custom figure.');
    }
  });
}

/**
 * Reconstruct only declared persistent fields. Never spread untrusted JSON
 * into the workspace, including runtime data or prototype-related keys.
 */
function decodeState(value: unknown, path: string): PixelHQState {
  const item = objectValue(value, path);
  const defaults = createDefaultState();

  const metroLines = required(item, 'metroLines', path, entities(decodeMetroLine));
  const spaces = required(item, 'spaces', path, entities(decodeSpace));
  const pets = required(item, 'pets', path, entities(decodePet));
  const activeSpaceId = required(item, 'activeSpaceId', path, identifier);

  if (metroLines.length === 0) {
    return fail(`${path}.metroLines`, 'At least one metro line is required.');
  }

  if (spaces.length === 0) {
    return fail(`${path}.spaces`, 'At least one space is required.');
  }

  const defaultSelectedPetId =
    defaults.selectedPetId !== null &&
    pets.some((pet) => pet.id === defaults.selectedPetId && pet.spaceId === activeSpaceId)
      ? defaults.selectedPetId
      : null;

  const pomodoroDefaults: PomodoroState = {
    ...defaults.pomodoro,
    linkedSpaceId: activeSpaceId,
  };

  const state: PixelHQState = {
    theme: optional(item, 'theme', path, enumValue(THEMES), defaults.theme),
    activeTab: optional(item, 'activeTab', path, enumValue(TABS), defaults.activeTab),
    activeSpaceId,
    showAllSpaces: optional(
      item,
      'showAllSpaces',
      path,
      booleanValue,
      defaults.showAllSpaces ?? false,
    ),
    selectedPetId: optional(
      item,
      'selectedPetId',
      path,
      nullableIdentifier,
      defaultSelectedPetId,
    ),
    use24HourClock: optional(
      item,
      'use24HourClock',
      path,
      booleanValue,
      defaults.use24HourClock,
    ),
    pets,
    spaces,
    metroLines,
    tasks: required(item, 'tasks', path, entities(decodeTask)),
    exams: required(item, 'exams', path, entities(decodeExam)),
    notes: required(item, 'notes', path, entities(decodeNote)),
    customFigures: optional(
      item,
      'customFigures',
      path,
      entities(decodeFigure),
      defaults.customFigures,
    ),
    pomodoro: optional(
      item,
      'pomodoro',
      path,
      (source, fieldPath) => decodePomodoro(source, fieldPath, pomodoroDefaults),
      pomodoroDefaults,
    ),
    ambientChannels: optional(
      item,
      'ambientChannels',
      path,
      (source, fieldPath) =>
        decodeAmbientChannels(source, fieldPath, defaults.ambientChannels),
      defaults.ambientChannels,
    ),
    chiptunePreset: optional(
      item,
      'chiptunePreset',
      path,
      enumValue(CHIPTUNE_PRESETS),
      defaults.chiptunePreset,
    ),
    youtubeTracks: optional(
      item,
      'youtubeTracks',
      path,
      entities(decodeTrack),
      defaults.youtubeTracks,
    ),
    musicVolume: optional(item, 'musicVolume', path, volume, defaults.musicVolume),
    musicMuted: optional(item, 'musicMuted', path, booleanValue, defaults.musicMuted),
  };

  validateReferences(state, path);
  return state;
}

function exceedsSizeLimit(raw: string): boolean {
  // UTF-8 cannot be shorter than the corresponding UTF-16 code-unit count.
  if (raw.length > MAX_BACKUP_BYTES) {
    return true;
  }

  return new TextEncoder().encode(raw).byteLength > MAX_BACKUP_BYTES;
}

function readJson(raw: string): unknown {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return fail('backup', 'Expected a non-empty JSON string.');
  }

  if (exceedsSizeLimit(raw)) {
    return fail('backup', 'Payload exceeds the 2 MB limit.');
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed;
  } catch {
    return fail('backup', 'Invalid JSON.');
  }
}

function decodeBackup(value: unknown): PixelHQState {
  const payload = objectValue(value, 'backup');

  if (!hasOwn(payload, 'version') || payload.version !== 1) {
    return fail('backup.version', 'Unsupported backup version. Expected version 1.');
  }

  required(payload, 'exportedAt', 'backup', timestamp);
  return required(payload, 'state', 'backup', decodeState);
}

/**
 * Read the persisted workspace without accessing browser APIs during SSR.
 * Corrupt or unavailable storage never prevents the application from loading.
 */
export function loadState(): PixelHQState {
  if (typeof window === 'undefined') {
    return createDefaultState();
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);

    if (raw === null) {
      return createDefaultState();
    }

    const stored = objectValue(readJson(raw), 'storage');

    // Accept both the local state representation and a versioned v1 envelope.
    if (hasOwn(stored, 'version') || hasOwn(stored, 'state')) {
      return decodeBackup(stored);
    }

    return decodeState(stored, 'state');
  } catch {
    return createDefaultState();
  }
}

/** Persist a validated snapshot without overwriting a good save on failure. */
export function saveState(state: PixelHQState): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    const snapshot = decodeState(state, 'state');
    const serialized = JSON.stringify(snapshot);

    if (exceedsSizeLimit(serialized)) {
      return;
    }

    window.localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // Storage may be blocked, unavailable, or above the browser quota.
    // Invalid snapshots must not replace the last known-good workspace.
  }
}

/** Return an independent, sanitized v1 snapshot with no runtime-only fields. */
export function exportBackupV1(state: PixelHQState): BackupPayloadV1 {
  const payload: BackupPayloadV1 = {
    version: 1,
    exportedAt: new Date().toISOString(),
    state: decodeState(state, 'state'),
  };

  if (exceedsSizeLimit(JSON.stringify(payload))) {
    throw new RangeError('Backup payload exceeds the 2 MB limit.');
  }

  return payload;
}

/** Validate untrusted backup JSON without changing local storage. */
export function parseAndValidateBackup(raw: string): BackupResult {
  try {
    const state = decodeBackup(readJson(raw));
    return { ok: true, state };
  } catch (error: unknown) {
    return {
      ok: false,
      error:
        error instanceof ValidationError
          ? error.message
          : 'Unable to validate the backup payload.',
    };
  }
}
