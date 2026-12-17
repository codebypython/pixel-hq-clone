import type { PomodoroState, StudyTask } from './types';

const SECONDS_PER_MINUTE = 60;
const MS_PER_DAY = 86_400_000;
const FOCUS_SESSIONS_PER_LONG_BREAK = 4;
const LONG_BREAK_MULTIPLIER = 3;
const XP_PER_FOCUS = 25;
const XP_PER_LEVEL = 100;
const URGENT_EXAM_DAYS = 3;
const SOON_EXAM_DAYS = 7;

const TASK_PRIORITY_RANK: Record<StudyTask['priority'], number> = {
  high: 0,
  medium: 1,
  low: 2,
};

interface PomodoroTickResult {
  next: PomodoroState;
  completedFocus: boolean;
}

interface LevelProgress {
  level: number;
  currentXp: number;
  nextLevelXp: number;
}

interface ExamCountdown {
  daysLeft: number;
  label: string;
  urgency: 'past' | 'urgent' | 'soon' | 'normal';
}

/** Advance a running timer by one second, stopping at phase boundaries. */
export function tickPomodoro(state: PomodoroState): PomodoroTickResult {
  if (!state.running) {
    return { next: state, completedFocus: false };
  }

  if (state.remainingSeconds > 1) {
    return {
      next: {
        ...state,
        remainingSeconds: state.remainingSeconds - 1,
      },
      completedFocus: false,
    };
  }

  if (state.mode === 'focus') {
    const completedSessions = state.completedSessions + 1;
    const longBreak =
      completedSessions % FOCUS_SESSIONS_PER_LONG_BREAK === 0;
    const breakDuration =
      state.breakMinutes * (longBreak ? LONG_BREAK_MULTIPLIER : 1);

    return {
      next: {
        ...state,
        mode: longBreak ? 'long-break' : 'short-break',
        remainingSeconds: breakDuration * SECONDS_PER_MINUTE,
        running: false,
        completedSessions,
        xp: state.xp + XP_PER_FOCUS,
      },
      completedFocus: true,
    };
  }

  return {
    next: {
      ...state,
      mode: 'focus',
      remainingSeconds: state.focusMinutes * SECONDS_PER_MINUTE,
      running: false,
    },
    completedFocus: false,
  };
}

/** Reset the timer to focus while preserving XP, sessions, and integrations. */
export function setPomodoroPreset(
  state: PomodoroState,
  focusMinutes: number,
  breakMinutes: number,
): PomodoroState {
  if (
    !Number.isSafeInteger(focusMinutes) ||
    !Number.isSafeInteger(breakMinutes) ||
    focusMinutes <= 0 ||
    breakMinutes <= 0
  ) {
    return state;
  }

  return {
    ...state,
    mode: 'focus',
    focusMinutes,
    breakMinutes,
    remainingSeconds: focusMinutes * SECONDS_PER_MINUTE,
    running: false,
  };
}

/** Levels start at one, with progress measured within the current level. */
export function computeLevelFromXp(xp: number): LevelProgress {
  const totalXp = Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;

  return {
    level: Math.floor(totalXp / XP_PER_LEVEL) + 1,
    currentXp: totalXp % XP_PER_LEVEL,
    nextLevelXp: XP_PER_LEVEL,
  };
}

/** Missing or invalid deadlines sort after valid deadlines. */
function getDueTimestamp(dueDate: string): number {
  const timestamp = Date.parse(dueDate);
  return Number.isFinite(timestamp) ? timestamp : Number.POSITIVE_INFINITY;
}

/**
 * Sort unfinished tasks first, then by earliest deadline and highest priority.
 * Equal-ranked tasks retain their original relative order.
 */
export function sortTasksByUrgency(tasks: StudyTask[]): StudyTask[] {
  return [...tasks].sort((a, b) => {
    const completionOrder =
      Number(a.status === 'done') - Number(b.status === 'done');

    if (completionOrder !== 0) {
      return completionOrder;
    }

    const dueA = getDueTimestamp(a.dueDate);
    const dueB = getDueTimestamp(b.dueDate);

    if (dueA !== dueB) {
      return dueA - dueB;
    }

    return TASK_PRIORITY_RANK[a.priority] - TASK_PRIORITY_RANK[b.priority];
  });
}

/**
 * Compare UTC calendar days rather than elapsed 24-hour intervals.
 * Passing nowMs explicitly makes the result deterministic.
 */
export function getExamCountdown(
  examDateIso: string,
  nowMs: number = Date.now(),
): ExamCountdown {
  const examMs = Date.parse(examDateIso);

  if (!Number.isFinite(examMs) || !Number.isFinite(nowMs)) {
    return {
      daysLeft: 0,
      label: 'Invalid date',
      urgency: 'normal',
    };
  }

  const daysLeft =
    Math.floor(examMs / MS_PER_DAY) - Math.floor(nowMs / MS_PER_DAY);

  if (daysLeft < 0) {
    const elapsedDays = Math.abs(daysLeft);

    return {
      daysLeft,
      label: elapsedDays === 1 ? 'Yesterday' : `${elapsedDays} days ago`,
      urgency: 'past',
    };
  }

  if (daysLeft === 0) {
    return { daysLeft, label: 'Today', urgency: 'urgent' };
  }

  if (daysLeft === 1) {
    return { daysLeft, label: 'Tomorrow', urgency: 'urgent' };
  }

  let urgency: ExamCountdown['urgency'] = 'normal';

  if (daysLeft <= URGENT_EXAM_DAYS) {
    urgency = 'urgent';
  } else if (daysLeft <= SOON_EXAM_DAYS) {
    urgency = 'soon';
  }

  return {
    daysLeft,
    label: `${daysLeft} days left`,
    urgency,
  };
}
