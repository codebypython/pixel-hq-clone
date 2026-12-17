import { describe, expect, it } from 'vitest';
import type { AgentPet, PetSpecies, PetStatus, PomodoroState } from '../src/lib/types';
import {
  DEFAULT_SPRITES,
  PIXEL_PALETTE_VARS,
  cloneGrid,
  validatePixelGrid,
} from '../src/lib/pixel-sprites';
import { createDefaultState } from '../src/lib/sample-data';
import {
  GRID_COLS,
  GRID_ROWS,
  compactPet,
  deriveVisualPetStatus,
  detectGitClashes,
  getPaperPileCount,
  getPaperPileSeverity,
  getPlantState,
  getSpTier,
  movePetToCell,
  settleAllShipped,
} from '../src/lib/office-engine';
import {
  computeLevelFromXp,
  getExamCountdown,
  tickPomodoro,
} from '../src/lib/study-engine';
import { exportBackupV1, parseAndValidateBackup } from '../src/lib/storage';

const NOW = Date.parse('2026-01-15T12:00:00.000Z');
const MINUTE = 60_000;
const MAX_BACKUP_BYTES = 2 * 1024 * 1024;

function makePet(overrides: Partial<AgentPet> = {}): AgentPet {
  return {
    id: 'pet-a',
    name: 'Test Pet',
    roleTitle: 'Software Architect',
    species: 'claude',
    spaceId: 'space-a',
    row: 0,
    col: 0,
    status: 'idle',
    hp: 85,
    sp: 60,
    model: 'claude-sonnet-4',
    branch: 'feature/a',
    activeFile: 'src/index.ts',
    worktreePath: '/workspace/a',
    subAgents: 2,
    helperBots: 1,
    shippedCount: 0,
    lastActiveAt: NOW,
    ...overrides,
  };
}

function makeTimer(overrides: Partial<PomodoroState> = {}): PomodoroState {
  return {
    mode: 'focus',
    focusMinutes: 25,
    breakMinutes: 5,
    remainingSeconds: 1500,
    running: true,
    linkedSpaceId: 'space-a',
    completedSessions: 0,
    xp: 0,
    syncMusic: true,
    ...overrides,
  };
}

describe('DEFAULT_SPRITES', () => {
  const species: PetSpecies[] = [
    'claude',
    'codex',
    'opencode',
    'antigravity',
    'hermes',
    'pi',
  ];

  it('provides exactly the six supported species', () => {
    expect(Object.keys(DEFAULT_SPRITES).sort()).toEqual([...species].sort());
    expect(Object.keys(DEFAULT_SPRITES)).toHaveLength(6);
  });

  it.each(species)('%s has a valid, nonempty 16 × 16 pixel grid', (name) => {
    const grid = DEFAULT_SPRITES[name];
    const palette = new Set(['transparent', ...Object.keys(PIXEL_PALETTE_VARS)]);

    expect(validatePixelGrid(grid)).toBe(true);
    expect(grid).toHaveLength(16);
    expect(new Set(grid).size).toBe(16);

    for (const row of grid) {
      expect(row).toHaveLength(16);
      expect(row.every((pixel) => palette.has(pixel))).toBe(true);
    }

    expect(grid.flat().some((pixel) => pixel !== 'transparent')).toBe(true);
    expect(grid.flat()).toContain('transparent');
  });

  it('rejects malformed dimensions and unknown palette entries', () => {
    const grid = cloneGrid(DEFAULT_SPRITES.claude);
    expect(validatePixelGrid(grid.slice(0, 15))).toBe(false);
    expect(validatePixelGrid(grid.map((row) => row.slice(0, 15)))).toBe(false);
    expect(validatePixelGrid([...grid, grid[0]])).toBe(false);

    const invalid = grid.map((row): string[] => [...row]);
    invalid[0]![0] = 'unknown-color';
    expect(validatePixelGrid(invalid)).toBe(false);
    expect(validatePixelGrid(DEFAULT_SPRITES.claude)).toBe(true);
  });

  it('rejects sparse grids and missing cells', () => {
    const grid = cloneGrid(DEFAULT_SPRITES.pi);
    delete grid[0]![0];
    expect(validatePixelGrid(grid)).toBe(false);
    expect(validatePixelGrid(new Array(16))).toBe(false);
    expect(validatePixelGrid(null)).toBe(false);
  });
});

describe('movePetToCell', () => {
  it('moves only the selected pet to a free cell without mutating the input', () => {
    const first = makePet();
    const second = makePet({ id: 'pet-b', col: 1 });
    const pets = [first, second];
    const before = structuredClone(pets);

    const moved = movePetToCell(pets, first.id, 2, 3);

    expect(moved).not.toBe(pets);
    expect(moved).toEqual([{ ...first, row: 2, col: 3 }, second]);
    expect(moved[0]).not.toBe(first);
    expect(moved[1]).toBe(second);
    expect(pets).toEqual(before);
  });

  it('refuses a cell occupied by another pet on the same floor', () => {
    const pets = [makePet(), makePet({ id: 'pet-b', row: 1, col: 2 })];
    const before = structuredClone(pets);

    expect(movePetToCell(pets, 'pet-a', 1, 2)).toBe(pets);
    expect(pets).toEqual(before);
  });

  it('allows identical coordinates on different floors', () => {
    const first = makePet();
    const otherFloor = makePet({ id: 'pet-b', spaceId: 'space-b', row: 1, col: 2 });
    const moved = movePetToCell([first, otherFloor], first.id, 1, 2);

    expect(moved[0]).toEqual({ ...first, row: 1, col: 2 });
    expect(moved[1]).toBe(otherFloor);
  });

  it.each([
    [-1, 0],
    [0, -1],
    [GRID_ROWS, 0],
    [0, GRID_COLS],
    [0.5, 1],
    [1, 1.5],
    [Number.NaN, 1],
    [1, Number.POSITIVE_INFINITY],
  ])('rejects invalid coordinates (%s, %s)', (row, col) => {
    const pets = [makePet()];
    expect(movePetToCell(pets, 'pet-a', row, col)).toBe(pets);
  });

  it('returns the original array for an unknown pet or its current position', () => {
    const pets = [makePet()];
    expect(movePetToCell(pets, 'missing', 1, 1)).toBe(pets);
    expect(movePetToCell(pets, 'pet-a', 0, 0)).toBe(pets);
  });
});

describe('deriveVisualPetStatus', () => {
  it.each([
    { elapsed: -1, expected: 'idle' },
    { elapsed: 0, expected: 'idle' },
    { elapsed: 2 * MINUTE - 1, expected: 'idle' },
    { elapsed: 2 * MINUTE, expected: 'idle' },
    { elapsed: 2 * MINUTE + 1, expected: 'snooze' },
    { elapsed: 5 * MINUTE - 1, expected: 'snooze' },
    { elapsed: 5 * MINUTE, expected: 'snooze' },
    { elapsed: 5 * MINUTE + 1, expected: 'alarm' },
    { elapsed: 60 * MINUTE, expected: 'alarm' },
  ])('derives $expected after $elapsed ms of inactivity', ({ elapsed, expected }) => {
    const pet = makePet({ lastActiveAt: NOW - elapsed });
    const before = { ...pet };

    expect(deriveVisualPetStatus(pet, NOW)).toBe(expected);
    expect(pet).toEqual(before);
    expect(pet.status).toBe('idle');
  });

  const explicitStatuses: PetStatus[] = [
    'working', 'needs-you', 'shipped', 'snooze', 'alarm',
  ];

  it.each(explicitStatuses)('preserves explicit %s status regardless of inactivity', (status) => {
    const pet = makePet({ status, lastActiveAt: NOW - 60 * MINUTE });
    expect(deriveVisualPetStatus(pet, NOW)).toBe(status);
  });
});

describe('paper pile indicators', () => {
  it.each([
    [-50, 0],
    [0, 0],
    [9.99, 0],
    [10, 1],
    [19.99, 1],
    [50, 5],
    [89, 8],
    [99.99, 9],
    [100, 10],
    [150, 10],
  ])('getPaperPileCount(%s) returns %s', (hp, expected) => {
    expect(getPaperPileCount(hp)).toBe(expected);
  });

  it.each([
    { hp: 0, expected: 'normal' },
    { hp: 80, expected: 'normal' },
    { hp: 80.01, expected: 'high' },
    { hp: 81, expected: 'high' },
    { hp: 95, expected: 'high' },
    { hp: 95.01, expected: 'critical' },
    { hp: 96, expected: 'critical' },
    { hp: 100, expected: 'critical' },
  ])('getPaperPileSeverity($hp) returns $expected', ({ hp, expected }) => {
    expect(getPaperPileSeverity(hp)).toBe(expected);
  });
});

describe('compactPet', () => {
  const allowed: PetStatus[] = ['idle', 'snooze', 'alarm'];
  const refused: PetStatus[] = ['working', 'needs-you', 'shipped'];

  it.each(allowed)('compacts a %s pet and restarts its inactivity timer', (status) => {
    const target = makePet({ status, hp: 96, lastActiveAt: NOW - 10 * MINUTE });
    const other = makePet({ id: 'pet-b', status: 'working', col: 1 });
    const pets = [target, other];
    const before = structuredClone(pets);

    const result = compactPet(pets, target.id, NOW);

    expect(result.compacted).toBe(true);
    expect(result.pets).not.toBe(pets);
    expect(result.pets[0]).toEqual({
      ...target,
      hp: 20,
      status: 'idle',
      lastActiveAt: NOW,
    });
    expect(result.pets[0]).not.toBe(target);
    expect(result.pets[1]).toBe(other);
    expect(deriveVisualPetStatus(result.pets[0]!, NOW)).toBe('idle');
    expect(pets).toEqual(before);
  });

  it.each(refused)('refuses to compact a %s pet', (status) => {
    const pets = [makePet({ status, hp: 98, lastActiveAt: NOW - 10 * MINUTE })];
    const before = structuredClone(pets);
    const result = compactPet(pets, 'pet-a', NOW);

    expect(result.compacted).toBe(false);
    expect(result.pets).toBe(pets);
    expect(pets).toEqual(before);
  });

  it.each([0, 5, 19, 20])('does not increase an existing HP value of %s', (hp) => {
    const result = compactPet([makePet({ hp })], 'pet-a', NOW);
    expect(result.compacted).toBe(true);
    expect(result.pets[0]?.hp).toBe(hp);
  });

  it('refuses an unknown pet identifier', () => {
    const pets = [makePet()];
    const result = compactPet(pets, 'missing', NOW);
    expect(result.compacted).toBe(false);
    expect(result.pets).toBe(pets);
  });
});

describe('getSpTier', () => {
  it.each([
    { sp: 0, tier: 'crit' },
    { sp: 10, tier: 'crit' },
    { sp: 10.01, tier: 'warn' },
    { sp: 11, tier: 'warn' },
    { sp: 30, tier: 'warn' },
    { sp: 30.01, tier: 'ok' },
    { sp: 31, tier: 'ok' },
    { sp: 100, tier: 'ok' },
  ])('classifies $sp SP as $tier', ({ sp, tier }) => {
    expect(getSpTier(sp)).toBe(tier);
  });
});

describe('getPlantState', () => {
  it('starts as a healthy seedling in an empty office', () => {
    expect(getPlantState([], NOW)).toEqual({
      stage: 'seedling',
      drooping: false,
      totalShipped: 0,
    });
  });

  it.each([
    { shippedCount: 0, stage: 'seedling' },
    { shippedCount: 3, stage: 'seedling' },
    { shippedCount: 4, stage: 'sprout' },
    { shippedCount: 11, stage: 'sprout' },
    { shippedCount: 12, stage: 'leafy' },
    { shippedCount: 29, stage: 'leafy' },
    { shippedCount: 30, stage: 'bloom' },
    { shippedCount: 100, stage: 'bloom' },
  ])('reaches $stage at $shippedCount shipped', ({ shippedCount, stage }) => {
    expect(getPlantState([makePet({ shippedCount })], NOW)).toEqual({
      stage,
      drooping: false,
      totalShipped: shippedCount,
    });
  });

  it('aggregates shipped counts across pets, statuses and floors', () => {
    const pets = [
      makePet({ shippedCount: 11, status: 'working' }),
      makePet({ id: 'pet-b', shippedCount: 12, status: 'shipped' }),
      makePet({ id: 'pet-c', spaceId: 'space-b', shippedCount: 7 }),
    ];

    expect(getPlantState(pets, NOW)).toEqual({
      stage: 'bloom',
      totalShipped: 30,
      drooping: false,
    });
  });

  const waitingStatuses: PetStatus[] = ['needs-you', 'alarm', 'idle'];

  it.each(waitingStatuses)('droops for %s only after five minutes', (status) => {
    const pet = makePet({ status, shippedCount: 30, lastActiveAt: NOW - 5 * MINUTE });

    expect(getPlantState([pet], NOW).drooping).toBe(false);
    expect(getPlantState([pet], NOW + 1)).toEqual({
      stage: 'bloom',
      totalShipped: 30,
      drooping: true,
    });
  });

  const nonWaitingStatuses: PetStatus[] = ['working', 'shipped', 'snooze'];

  it.each(nonWaitingStatuses)('does not droop for a long-inactive %s pet', (status) => {
    const pet = makePet({ status, lastActiveAt: NOW - 60 * MINUTE });
    expect(getPlantState([pet], NOW).drooping).toBe(false);
  });

  it('keeps drooping when even one pet is waiting too long', () => {
    const pets = [
      makePet({ status: 'needs-you', lastActiveAt: NOW - 6 * MINUTE }),
      makePet({ id: 'pet-b', status: 'working', shippedCount: 12 }),
    ];
    expect(getPlantState(pets, NOW)).toEqual({
      stage: 'leafy',
      drooping: true,
      totalShipped: 12,
    });
  });
});

describe('detectGitClashes', () => {
  it('reports reciprocal clashes for the same file in different worktrees', () => {
    const first = makePet();
    const second = makePet({
      id: 'pet-b',
      branch: 'feature/b',
      worktreePath: '/workspace/b',
    });

    expect(detectGitClashes([first, second])).toEqual({
      'pet-a': { type: 'clash', file: 'src/index.ts', peerIds: ['pet-b'] },
      'pet-b': { type: 'clash', file: 'src/index.ts', peerIds: ['pet-a'] },
    });
  });

  it.each(['src/index.ts', 'src/other.ts'])('reports same-folder for shared worktree with file %s', (activeFile) => {
    const first = makePet();
    const second = makePet({ id: 'pet-b', activeFile });

    expect(detectGitClashes([first, second])).toEqual({
      'pet-a': { type: 'same-folder', file: first.activeFile, peerIds: ['pet-b'] },
      'pet-b': { type: 'same-folder', file: activeFile, peerIds: ['pet-a'] },
    });
  });

  it('prioritizes cross-worktree clashes over shared-folder warnings', () => {
    const pets = [
      makePet(),
      makePet({ id: 'pet-b', activeFile: 'src/other.ts' }),
      makePet({ id: 'pet-c', worktreePath: '/workspace/c' }),
    ];

    expect(detectGitClashes(pets)).toEqual({
      'pet-a': { type: 'clash', file: 'src/index.ts', peerIds: ['pet-c'] },
      'pet-b': { type: 'same-folder', file: 'src/other.ts', peerIds: ['pet-a'] },
      'pet-c': { type: 'clash', file: 'src/index.ts', peerIds: ['pet-a'] },
    });
  });

  it('trims paths and includes every conflicting peer exactly once', () => {
    const pets = [
      makePet({ activeFile: '  src/index.ts  ' }),
      makePet({ id: 'pet-b', worktreePath: ' /workspace/b ' }),
      makePet({ id: 'pet-c', worktreePath: '/workspace/c' }),
    ];
    const before = structuredClone(pets);
    const clashes = detectGitClashes(pets);

    expect(clashes['pet-a']).toEqual({
      type: 'clash',
      file: 'src/index.ts',
      peerIds: ['pet-b', 'pet-c'],
    });
    expect(clashes['pet-b']?.peerIds).toEqual(['pet-a', 'pet-c']);
    expect(clashes['pet-c']?.peerIds).toEqual(['pet-a', 'pet-b']);
    expect(pets).toEqual(before);
  });

  it('ignores missing paths, blank filenames across worktrees and unrelated files', () => {
    const pets = [
      makePet(),
      makePet({ id: 'pet-b', worktreePath: '  ' }),
      makePet({ id: 'pet-c', worktreePath: '/workspace/c', activeFile: '' }),
      makePet({ id: 'pet-d', worktreePath: '/workspace/d', activeFile: ' ' }),
      makePet({ id: 'pet-e', worktreePath: '/workspace/e', activeFile: 'src/other.ts' }),
    ];
    expect(detectGitClashes(pets)).toEqual({});
    expect(detectGitClashes([])).toEqual({});
    expect(detectGitClashes([makePet()])).toEqual({});
  });

  it('detects the intentional Claude and Codex clash in the default workspace', () => {
    const clashes = detectGitClashes(createDefaultState().pets);
    expect(clashes['pet-claude']).toEqual({
      type: 'clash',
      file: 'src/app/api/agent-chat/route.ts',
      peerIds: ['pet-codex'],
    });
    expect(clashes['pet-codex']?.peerIds).toEqual(['pet-claude']);
  });
});

describe('settleAllShipped', () => {
  it('settles all shipped pets without double-counting their work', () => {
    const first = makePet({ status: 'shipped', shippedCount: 12, lastActiveAt: NOW - MINUTE });
    const second = makePet({ id: 'pet-b', status: 'working', shippedCount: 4 });
    const third = makePet({
      id: 'pet-c',
      spaceId: 'space-b',
      status: 'shipped',
      shippedCount: 18,
      lastActiveAt: NOW - 10 * MINUTE,
    });
    const pets = [first, second, third];
    const before = structuredClone(pets);
    const result = settleAllShipped(pets, NOW);

    expect(result.settledCount).toBe(2);
    expect(result.pets).not.toBe(pets);
    expect(result.pets).toEqual([
      { ...first, status: 'idle', lastActiveAt: NOW },
      second,
      { ...third, status: 'idle', lastActiveAt: NOW },
    ]);
    expect(result.pets[1]).toBe(second);
    expect(getPlantState(result.pets, NOW).totalShipped).toBe(34);
    expect(pets).toEqual(before);

    const repeated = settleAllShipped(result.pets, NOW + MINUTE);
    expect(repeated.settledCount).toBe(0);
    expect(repeated.pets).toBe(result.pets);
  });

  it('preserves the original array when nothing is shipped', () => {
    const pets = [makePet(), makePet({ id: 'pet-b', status: 'needs-you' })];
    const result = settleAllShipped(pets, NOW);
    expect(result.settledCount).toBe(0);
    expect(result.pets).toBe(pets);
    expect(settleAllShipped([], NOW)).toEqual({ pets: [], settledCount: 0 });
  });
});

describe('tickPomodoro', () => {
  it('does not advance a paused timer, even at a phase boundary', () => {
    const timer = makeTimer({ running: false, remainingSeconds: 1 });
    const result = tickPomodoro(timer);
    expect(result.completedFocus).toBe(false);
    expect(result.next).toBe(timer);
  });

  it('decrements a running timer by exactly one second without mutating it', () => {
    const timer = makeTimer({ remainingSeconds: 2, xp: 50, completedSessions: 2 });
    const before = { ...timer };
    const result = tickPomodoro(timer);

    expect(result).toEqual({
      next: { ...timer, remainingSeconds: 1 },
      completedFocus: false,
    });
    expect(result.next).not.toBe(timer);
    expect(timer).toEqual(before);
  });

  it.each([0, 1])('finishes focus at %s seconds and awards exactly 25 XP', (remainingSeconds) => {
    const timer = makeTimer({
      remainingSeconds,
      completedSessions: 1,
      xp: 25,
      breakMinutes: 7,
      syncMusic: false,
    });
    const result = tickPomodoro(timer);

    expect(result).toEqual({
      completedFocus: true,
      next: {
        ...timer,
        mode: 'short-break',
        remainingSeconds: 420,
        running: false,
        completedSessions: 2,
        xp: 50,
      },
    });
    expect(tickPomodoro(result.next)).toEqual({ next: result.next, completedFocus: false });
  });

  it.each([3, 7, 11])('starts a triple-length long break after session %s + 1', (completedSessions) => {
    const timer = makeTimer({
      remainingSeconds: 1,
      completedSessions,
      xp: completedSessions * 25,
      breakMinutes: 6,
    });
    const result = tickPomodoro(timer);

    expect(result.completedFocus).toBe(true);
    expect(result.next).toEqual({
      ...timer,
      mode: 'long-break',
      remainingSeconds: 18 * 60,
      running: false,
      completedSessions: completedSessions + 1,
      xp: timer.xp + 25,
    });
  });

  const breakModes: PomodoroState['mode'][] = ['short-break', 'long-break'];

  it.each(breakModes)('returns from %s to paused focus without awarding XP', (mode) => {
    const timer = makeTimer({
      mode,
      remainingSeconds: 1,
      focusMinutes: 40,
      completedSessions: 4,
      xp: 100,
    });
    expect(tickPomodoro(timer)).toEqual({
      completedFocus: false,
      next: {
        ...timer,
        mode: 'focus',
        remainingSeconds: 2400,
        running: false,
      },
    });
  });
});

describe('computeLevelFromXp', () => {
  it.each([
    { xp: -100, level: 1, currentXp: 0 },
    { xp: 0, level: 1, currentXp: 0 },
    { xp: 25, level: 1, currentXp: 25 },
    { xp: 99.99, level: 1, currentXp: 99 },
    { xp: 100, level: 2, currentXp: 0 },
    { xp: 101, level: 2, currentXp: 1 },
    { xp: 199, level: 2, currentXp: 99 },
    { xp: 200, level: 3, currentXp: 0 },
    { xp: 375.9, level: 4, currentXp: 75 },
    { xp: Number.NaN, level: 1, currentXp: 0 },
    { xp: Number.POSITIVE_INFINITY, level: 1, currentXp: 0 },
    { xp: Number.NEGATIVE_INFINITY, level: 1, currentXp: 0 },
  ])('maps $xp XP to level $level with $currentXp current XP', ({ xp, level, currentXp }) => {
    expect(computeLevelFromXp(xp)).toEqual({ level, currentXp, nextLevelXp: 100 });
  });

  it('levels up after completing four focus sessions', () => {
    let timer = makeTimer();
    for (let session = 0; session < 4; session += 1) {
      timer = tickPomodoro({
        ...timer,
        mode: 'focus',
        running: true,
        remainingSeconds: 1,
      }).next;
    }
    expect(timer.completedSessions).toBe(4);
    expect(timer.mode).toBe('long-break');
    expect(computeLevelFromXp(timer.xp)).toEqual({ level: 2, currentXp: 0, nextLevelXp: 100 });
  });
});

describe('getExamCountdown', () => {
  it.each([
    { date: '2026-01-12', daysLeft: -3, label: '3 days ago', urgency: 'past' },
    { date: '2026-01-14', daysLeft: -1, label: 'Yesterday', urgency: 'past' },
    { date: '2026-01-15', daysLeft: 0, label: 'Today', urgency: 'urgent' },
    { date: '2026-01-16', daysLeft: 1, label: 'Tomorrow', urgency: 'urgent' },
    { date: '2026-01-17', daysLeft: 2, label: '2 days left', urgency: 'urgent' },
    { date: '2026-01-18', daysLeft: 3, label: '3 days left', urgency: 'urgent' },
    { date: '2026-01-19', daysLeft: 4, label: '4 days left', urgency: 'soon' },
    { date: '2026-01-22', daysLeft: 7, label: '7 days left', urgency: 'soon' },
    { date: '2026-01-23', daysLeft: 8, label: '8 days left', urgency: 'normal' },
  ])('classifies $date as $urgency: $label', ({ date, daysLeft, label, urgency }) => {
    expect(getExamCountdown(date, NOW)).toEqual({ daysLeft, label, urgency });
  });

  it('compares UTC calendar days instead of elapsed 24-hour periods', () => {
    const beforeMidnight = Date.parse('2026-01-15T23:59:59.999Z');
    expect(getExamCountdown('2026-01-16T00:00:00.000Z', beforeMidnight)).toEqual({
      daysLeft: 1,
      label: 'Tomorrow',
      urgency: 'urgent',
    });
    expect(getExamCountdown('2026-01-16T06:00:00+07:00', NOW).daysLeft).toBe(0);
  });

  it('handles leap days and year boundaries', () => {
    expect(getExamCountdown('2024-03-01', Date.parse('2024-02-28T12:00:00Z')).daysLeft).toBe(2);
    expect(getExamCountdown('2027-01-01', Date.parse('2026-12-31T23:00:00Z')).daysLeft).toBe(1);
  });

  it('returns the invalid-date fallback for invalid inputs', () => {
    const fallback = { daysLeft: 0, label: 'Invalid date', urgency: 'normal' };
    expect(getExamCountdown('not-a-date', NOW)).toEqual(fallback);
    expect(getExamCountdown('', NOW)).toEqual(fallback);
    expect(getExamCountdown('2026-01-15', Number.NaN)).toEqual(fallback);
  });
});

describe('Backup JSON v1', () => {
  it('exports an independent v1 snapshot with a valid ISO timestamp', () => {
    const state = createDefaultState();
    const before = structuredClone(state);
    const backup = exportBackupV1(state);

    expect(backup.version).toBe(1);
    expect(new Date(backup.exportedAt).toISOString()).toBe(backup.exportedAt);
    expect(backup.state).toEqual(before);
    expect(backup.state).not.toBe(state);
    expect(backup.state.pets).not.toBe(state.pets);
    expect(backup.state.pets[0]).not.toBe(state.pets[0]);
    expect(backup.state.pomodoro).not.toBe(state.pomodoro);

    state.pets[0]!.hp = 1;
    state.notes[0]!.content = 'Changed after export';
    state.pomodoro.xp = 999;
    expect(backup.state).toEqual(before);
  });

  it('round-trips a valid workspace including a custom figure and Unicode content', () => {
    const state = createDefaultState();
    state.theme = 'nord';
    state.activeTab = 'study';
    state.showAllSpaces = true;
    state.pomodoro.xp = 175;
    state.notes[0]!.content = '# Ôn tập\n\n- [x] Lập trình mạng';
    state.customFigures.push({
      id: 'figure-claude',
      name: 'Cua tùy chỉnh',
      species: 'claude',
      grid: cloneGrid(DEFAULT_SPRITES.claude),
      updatedAt: new Date(NOW).toISOString(),
    });
    state.pets[0]!.customFigureId = 'figure-claude';

    const backup = exportBackupV1(state);
    const result = parseAndValidateBackup(JSON.stringify(backup));

    expect(result).toEqual({ ok: true, state });
    if (!result.ok) throw new Error(result.error);
    expect(result.state.customFigures[0]?.grid).toEqual(DEFAULT_SPRITES.claude);
    expect(result.state.customFigures[0]?.grid).not.toBe(state.customFigures[0]?.grid);
    expect(result.state.notes[0]?.content).toBe(state.notes[0]?.content);
  });

  it.each([0, 2, -1, '1', null])('rejects unsupported version %s', (version) => {
    const backup = exportBackupV1(createDefaultState());
    const result = parseAndValidateBackup(JSON.stringify({ ...backup, version }));
    expect(result).toEqual({ ok: false, error: expect.stringContaining('backup.version') });
  });

  it.each(['', '   ', '{', '{"version":1,}', 'not JSON', '[1,'])('rejects malformed or empty JSON: %s', (raw) => {
    expect(parseAndValidateBackup(raw)).toEqual({
      ok: false,
      error: expect.any(String),
    });
  });

  it.each(['null', '[]', '{}', '42', '{"version":1}'])('rejects incomplete backup envelopes: %s', (raw) => {
    expect(parseAndValidateBackup(raw).ok).toBe(false);
  });

  it('rejects an invalid exportedAt timestamp', () => {
    const backup = exportBackupV1(createDefaultState());
    const raw = JSON.stringify({ ...backup, exportedAt: '2026-02-30T00:00:00Z' });
    expect(parseAndValidateBackup(raw)).toEqual({
      ok: false,
      error: expect.stringContaining('backup.exportedAt'),
    });
  });

  it('accepts exactly 2 MiB and rejects one additional byte', () => {
    const raw = JSON.stringify(exportBackupV1(createDefaultState()));
    const byteLength = new TextEncoder().encode(raw).byteLength;
    const atLimit = raw + ' '.repeat(MAX_BACKUP_BYTES - byteLength);

    expect(new TextEncoder().encode(atLimit).byteLength).toBe(MAX_BACKUP_BYTES);
    expect(parseAndValidateBackup(atLimit).ok).toBe(true);
    expect(parseAndValidateBackup(atLimit + ' ')).toEqual({
      ok: false,
      error: expect.stringContaining('2 MB'),
    });
  });

  it('rejects an oversized ASCII payload before JSON parsing', () => {
    const raw = 'x'.repeat(MAX_BACKUP_BYTES + 1);
    expect(parseAndValidateBackup(raw)).toEqual({
      ok: false,
      error: expect.stringContaining('2 MB'),
    });
  });

  it('measures the size limit in UTF-8 bytes rather than string length', () => {
    const raw = JSON.stringify({ padding: '界'.repeat(700_000) });
    expect(raw.length).toBeLessThan(MAX_BACKUP_BYTES);
    expect(new TextEncoder().encode(raw).byteLength).toBeGreaterThan(MAX_BACKUP_BYTES);
    expect(parseAndValidateBackup(raw)).toEqual({
      ok: false,
      error: expect.stringContaining('2 MB'),
    });
  });

  it('rejects oversized exports even when individual notes are valid', () => {
    const state = createDefaultState();
    state.notes = Array.from({ length: 5 }, (_, index) => ({
      id: `note-${index}`,
      title: `Note ${index}`,
      folder: 'Test',
      content: 'a'.repeat(450_000),
      updatedAt: new Date(NOW).toISOString(),
    }));
    expect(() => exportBackupV1(state)).toThrow(RangeError);
  });

  it('rejects an out-of-range pet HP value', () => {
    const backup = exportBackupV1(createDefaultState());
    backup.state.pets[0]!.hp = 101;
    expect(parseAndValidateBackup(JSON.stringify(backup))).toEqual({
      ok: false,
      error: expect.stringContaining('backup.state.pets[0].hp'),
    });
  });

  it('rejects duplicate identifiers and unknown space references', () => {
    const duplicate = exportBackupV1(createDefaultState());
    duplicate.state.pets[1]!.id = duplicate.state.pets[0]!.id;
    expect(parseAndValidateBackup(JSON.stringify(duplicate))).toEqual({
      ok: false,
      error: expect.stringContaining('Duplicate identifier'),
    });

    const unknownSpace = exportBackupV1(createDefaultState());
    unknownSpace.state.pets[0]!.spaceId = 'missing-space';
    expect(parseAndValidateBackup(JSON.stringify(unknownSpace))).toEqual({
      ok: false,
      error: expect.stringContaining('Unknown space identifier'),
    });
  });

  it('rejects malformed persisted custom figure grids', () => {
    const backup = exportBackupV1(createDefaultState());
    backup.state.customFigures.push({
      id: 'invalid-figure',
      name: 'Invalid figure',
      species: 'pi',
      grid: cloneGrid(DEFAULT_SPRITES.pi).slice(0, 15),
      updatedAt: new Date(NOW).toISOString(),
    });
    expect(parseAndValidateBackup(JSON.stringify(backup))).toEqual({
      ok: false,
      error: expect.stringContaining('backup.state.customFigures[0].grid'),
    });
  });

  it('removes undeclared runtime fields from exported and imported state', () => {
    const state = {
      ...createDefaultState(),
      routerConnection: { online: true },
      transientChat: 'unpersisted text',
    };
    const backup = exportBackupV1(state);
    expect(backup.state).not.toHaveProperty('routerConnection');
    expect(backup.state).not.toHaveProperty('transientChat');

    const raw = JSON.stringify({
      ...backup,
      state: { ...backup.state, runtimeOnly: 'discard me' },
    });
    const result = parseAndValidateBackup(raw);
    if (!result.ok) throw new Error(result.error);
    expect(result.state).not.toHaveProperty('runtimeOnly');
    expect(result.state).toEqual(backup.state);
  });
});
