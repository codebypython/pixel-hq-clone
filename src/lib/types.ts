export type ThemeId = 'mocha' | 'light' | 'nord' | 'gruvbox';

export type PetSpecies =
  | 'claude'
  | 'codex'
  | 'opencode'
  | 'antigravity'
  | 'hermes'
  | 'pi';

export type PetStatus =
  | 'working'
  | 'needs-you'
  | 'shipped'
  | 'idle'
  | 'snooze'
  | 'alarm';

export type PixelColorKey =
  | 'transparent'
  | 'crab'
  | 'bot'
  | 'penguin'
  | 'astro'
  | 'hermes'
  | 'gold'
  | 'pi'
  | 'cream'
  | 'screen'
  | 'dark'
  | 'white'
  | 'green'
  | 'amber'
  | 'red'
  | 'blue'
  | 'pink';

/** A row-major pixel matrix. Persisted figures must be exactly 16 × 16. */
export type PixelGrid = PixelColorKey[][];

export interface CustomFigure {
  id: string;
  name: string;
  species: PetSpecies;
  grid: PixelGrid;
  updatedAt: string;
}

export interface AgentPet {
  id: string;
  name: string;
  roleTitle: string;
  species: PetSpecies;
  spaceId: string;
  row: number;
  col: number;
  status: PetStatus;
  hp: number;
  sp: number;
  model: string;
  branch: string;
  activeFile: string;
  worktreePath: string;
  subAgents: number;
  helperBots: number;
  shippedCount: number;
  lastActiveAt: number;
  customFigureId?: string;
}

export interface SpaceFloor {
  id: string;
  name: string;
  lineId: string;
  activeBranch: string;
}

export interface MetroLine {
  id: string;
  name: string;
  isOnline: boolean;
}

export interface StudyTask {
  id: string;
  title: string;
  course: string;
  status: 'todo' | 'doing' | 'review' | 'done';
  priority: 'low' | 'medium' | 'high';
  dueDate: string;
  pomodorosDone: number;
}

export interface ExamItem {
  id: string;
  course: string;
  examDate: string;
  room: string;
  note: string;
}

export interface MarkdownNote {
  id: string;
  title: string;
  folder: string;
  content: string;
  updatedAt: string;
}

export interface PomodoroState {
  mode: 'focus' | 'short-break' | 'long-break';
  focusMinutes: number;
  breakMinutes: number;
  remainingSeconds: number;
  running: boolean;
  linkedSpaceId: string;
  completedSessions: number;
  xp: number;
  syncMusic: boolean;
}

export interface YouTubeTrack {
  id: string;
  title: string;
  url: string;
  embedUrl: string;
  channel?: string;
}

export interface AmbientChannels {
  rain: number;
  cafe: number;
  ocean: number;
  brown: number;
  keystrokes: number;
}

export type ChiptunePreset = 'lofi-8bit' | 'cyber-sprint' | 'night-study';

export interface RouterProviderInfo {
  id: string;
  name: string;
  provider: string;
  model?: string;
  status: string;
}

export interface RouterStatusResponse {
  online: boolean;
  mode: 'local-9router' | 'client-fallback';
  providers: RouterProviderInfo[];
  checkedAt: string;
  message?: string;
}

export type TabId = 'desk' | 'study' | 'it' | 'git' | 'studio';

/**
 * Serializable workspace state shared by local persistence and Backup JSON v1.
 * Router connections, credentials, audio nodes, object URLs, and transient
 * chat streams belong to runtime state and must not be persisted here.
 */
export interface PixelHQState {
  theme: ThemeId;
  activeTab: TabId;
  activeSpaceId: string;
  selectedPetId: string | null;
  use24HourClock: boolean;
  pets: AgentPet[];
  spaces: SpaceFloor[];
  metroLines: MetroLine[];
  tasks: StudyTask[];
  exams: ExamItem[];
  notes: MarkdownNote[];
  customFigures: CustomFigure[];
  pomodoro: PomodoroState;
  ambientChannels: AmbientChannels;
  chiptunePreset: ChiptunePreset;
  youtubeTracks: YouTubeTrack[];
  musicVolume: number;
  musicMuted: boolean;
}

export interface BackupPayloadV1 {
  version: 1;
  exportedAt: string;
  state: PixelHQState;
}
