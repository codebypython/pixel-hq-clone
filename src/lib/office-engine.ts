import type { AgentPet, PetStatus } from './types';

export const GRID_ROWS = 3;
export const GRID_COLS = 4;

const SNOOZE_AFTER_MS = 120_000;
const ALARM_AFTER_MS = 300_000;
const PLANT_DROOP_AFTER_MS = 300_000;

type PaperPileSeverity = 'normal' | 'high' | 'critical';
type SpTier = 'ok' | 'warn' | 'crit';
type WindowPhase = 'dawn' | 'day' | 'dusk' | 'night';

interface PlantState {
  stage: 'seedling' | 'sprout' | 'leafy' | 'bloom';
  drooping: boolean;
  totalShipped: number;
}

interface GitClash {
  type: 'clash' | 'same-folder';
  file: string;
  peerIds: string[];
}

/** Move a pet only to an unoccupied, valid cell on its own floor. */
export function movePetToCell(
  pets: AgentPet[],
  petId: string,
  targetRow: number,
  targetCol: number,
): AgentPet[] {
  if (
    !Number.isInteger(targetRow) ||
    !Number.isInteger(targetCol) ||
    targetRow < 0 ||
    targetRow >= GRID_ROWS ||
    targetCol < 0 ||
    targetCol >= GRID_COLS
  ) {
    return pets;
  }

  const pet = pets.find((candidate) => candidate.id === petId);

  if (!pet || (pet.row === targetRow && pet.col === targetCol)) {
    return pets;
  }

  const occupied = pets.some(
    (candidate) =>
      candidate.id !== petId &&
      candidate.spaceId === pet.spaceId &&
      candidate.row === targetRow &&
      candidate.col === targetCol,
  );

  if (occupied) {
    return pets;
  }

  return pets.map((candidate) =>
    candidate.id === petId
      ? { ...candidate, row: targetRow, col: targetCol }
      : candidate,
  );
}

/** Derive inactivity visuals without changing the persisted pet status. */
export function deriveVisualPetStatus(
  pet: AgentPet,
  nowMs: number,
): PetStatus {
  if (pet.status !== 'idle') {
    return pet.status;
  }

  const inactiveMs = nowMs - pet.lastActiveAt;

  if (inactiveMs > ALARM_AFTER_MS) {
    return 'alarm';
  }

  if (inactiveMs > SNOOZE_AFTER_MS) {
    return 'snooze';
  }

  return pet.status;
}

export function getPaperPileCount(hp: number): number {
  return Math.floor(Math.max(0, Math.min(100, hp)) / 10);
}

export function getPaperPileSeverity(hp: number): PaperPileSeverity {
  if (hp > 95) {
    return 'critical';
  }

  if (hp > 80) {
    return 'high';
  }

  return 'normal';
}

/** Compact an inactive pet's context and restart its inactivity timer. */
export function compactPet(
  pets: AgentPet[],
  petId: string,
  nowMs: number,
): { pets: AgentPet[]; compacted: boolean } {
  const pet = pets.find((candidate) => candidate.id === petId);

  if (
    !pet ||
    (pet.status !== 'idle' &&
      pet.status !== 'snooze' &&
      pet.status !== 'alarm')
  ) {
    return { pets, compacted: false };
  }

  const nextPets = pets.map((candidate): AgentPet => {
    if (candidate.id !== petId) {
      return candidate;
    }

    return {
      ...candidate,
      hp: Math.min(20, candidate.hp),
      status: 'idle',
      lastActiveAt: nowMs,
    };
  });

  return { pets: nextPets, compacted: true };
}

export function getSpTier(sp: number): SpTier {
  if (sp <= 10) {
    return 'crit';
  }

  if (sp <= 30) {
    return 'warn';
  }

  return 'ok';
}

/** Aggregate shipped work and prolonged attention signals across the office. */
export function getPlantState(
  pets: AgentPet[],
  nowMs: number,
): PlantState {
  let totalShipped = 0;
  let drooping = false;

  for (const pet of pets) {
    totalShipped += pet.shippedCount;

    const status = deriveVisualPetStatus(pet, nowMs);

    if (
      (status === 'needs-you' || status === 'alarm') &&
      nowMs - pet.lastActiveAt > PLANT_DROOP_AFTER_MS
    ) {
      drooping = true;
    }
  }

  let stage: PlantState['stage'] = 'seedling';

  if (totalShipped >= 30) {
    stage = 'bloom';
  } else if (totalShipped >= 12) {
    stage = 'leafy';
  } else if (totalShipped >= 4) {
    stage = 'sprout';
  }

  return { stage, drooping, totalShipped };
}

/** Dawn 05:00–07:59, day 08:00–16:59, dusk 17:00–19:59. */
export function getWindowPhase(hour: number): WindowPhase {
  const normalizedHour = ((hour % 24) + 24) % 24;

  if (normalizedHour >= 5 && normalizedHour < 8) {
    return 'dawn';
  }

  if (normalizedHour >= 8 && normalizedHour < 17) {
    return 'day';
  }

  if (normalizedHour >= 17 && normalizedHour < 20) {
    return 'dusk';
  }

  return 'night';
}

/**
 * Detect shared worktrees and concurrent edits across different worktrees.
 * Cross-worktree file clashes take precedence over same-folder warnings.
 * Empty paths and filenames do not establish a collision.
 */
export function detectGitClashes(
  pets: AgentPet[],
): Record<string, GitClash> {
  const byFile = new Map<string, AgentPet[]>();
  const byWorktree = new Map<string, AgentPet[]>();

  for (const pet of pets) {
    const file = pet.activeFile.trim();
    const worktree = pet.worktreePath.trim();

    if (file && worktree) {
      const group = byFile.get(file);

      if (group) {
        group.push(pet);
      } else {
        byFile.set(file, [pet]);
      }
    }

    if (worktree) {
      const group = byWorktree.get(worktree);

      if (group) {
        group.push(pet);
      } else {
        byWorktree.set(worktree, [pet]);
      }
    }
  }

  const clashes = new Map<string, GitClash>();

  for (const pet of pets) {
    const file = pet.activeFile.trim();
    const worktree = pet.worktreePath.trim();

    if (!worktree) {
      continue;
    }

    const filePeers = (byFile.get(file) ?? [])
      .filter(
        (peer) =>
          peer.id !== pet.id && peer.worktreePath.trim() !== worktree,
      )
      .map((peer) => peer.id);

    if (filePeers.length > 0) {
      clashes.set(pet.id, {
        type: 'clash',
        file,
        peerIds: filePeers,
      });
      continue;
    }

    const folderPeers = (byWorktree.get(worktree) ?? [])
      .filter((peer) => peer.id !== pet.id)
      .map((peer) => peer.id);

    if (folderPeers.length > 0) {
      clashes.set(pet.id, {
        type: 'same-folder',
        file,
        peerIds: folderPeers,
      });
    }
  }

  return Object.fromEntries(clashes);
}

/** Return shipped pets to idle without counting their shipped work twice. */
export function settleAllShipped(
  pets: AgentPet[],
  nowMs: number,
): { pets: AgentPet[]; settledCount: number } {
  let settledCount = 0;

  const nextPets = pets.map((pet): AgentPet => {
    if (pet.status !== 'shipped') {
      return pet;
    }

    settledCount += 1;

    return {
      ...pet,
      status: 'idle',
      lastActiveAt: nowMs,
    };
  });

  return {
    pets: settledCount > 0 ? nextPets : pets,
    settledCount,
  };
}

/** Prioritize pets that have been waiting for attention the longest. */
export function getNeedsYouQueue(pets: AgentPet[]): AgentPet[] {
  return pets
    .filter((pet) => pet.status === 'needs-you')
    .sort((a, b) => a.lastActiveAt - b.lastActiveAt);
}
