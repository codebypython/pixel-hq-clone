'use client';

import {
  useMemo,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from 'react';
import { useHQ } from '@/components/hq-provider';
import { PixelSpriteSvg } from '@/components/pixel-sprite-svg';
import {
  detectGitClashes,
  deriveVisualPetStatus,
  getPaperPileCount,
  getPaperPileSeverity,
  getPlantState,
  getSpTier,
  getWindowPhase,
  GRID_COLS,
  GRID_ROWS,
} from '@/lib/office-engine';
import type { AgentPet } from '@/lib/types';

function PixelBar({
  value,
  kind,
}: {
  value: number;
  kind: 'hp' | 'sp';
}) {
  const bounded = Math.max(0, Math.min(100, value));
  return (
    <div
      aria-label={`${kind.toUpperCase()} ${bounded}%`}
      className={`office-meter office-meter-${kind}`}
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={bounded}
    >
      <span style={{ width: `${bounded}%` }} />
    </div>
  );
}

function Plant({ stage, drooping }: { stage: string; drooping: boolean }) {
  const leaves =
    stage === 'bloom'
      ? 5
      : stage === 'leafy'
        ? 4
        : stage === 'sprout'
          ? 2
          : 1;

  return (
    <div
      className={`office-plant office-plant-${stage}${drooping ? ' is-drooping' : ''}`}
      aria-label={`Office plant: ${stage}${drooping ? ', drooping' : ''}`}
      title={`${stage}${drooping ? ' · needs attention' : ''}`}
    >
      <span className="plant-stem" />
      {Array.from({ length: leaves }, (_, index) => (
        <span className={`plant-leaf plant-leaf-${index}`} key={index} />
      ))}
      {stage === 'bloom' && <span className="plant-bloom" />}
      <span className="plant-pot" />
    </div>
  );
}

export function OfficeScene() {
  const hq = useHQ();
  const { state } = hq;
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const allSpaces = Boolean(
    (state as typeof state & { showAllSpaces?: boolean }).showAllSpaces,
  );
  const spaces = allSpaces
    ? state.spaces
    : state.spaces.filter((space) => space.id === state.activeSpaceId);
  const pets = state.pets.filter((pet) =>
    allSpaces
      ? spaces.some((space) => space.id === pet.spaceId)
      : pet.spaceId === state.activeSpaceId,
  );
  const clashes = useMemo(() => detectGitClashes(pets), [pets]);
  const plant = getPlantState(pets, hq.nowMs || Date.now());
  const phase = getWindowPhase(new Date().getHours());
  const shipped = pets.reduce((sum, pet) => sum + pet.shippedCount, 0);
  const needsAttention = pets.filter(
    (pet) => deriveVisualPetStatus(pet, hq.nowMs || Date.now()) === 'needs-you',
  ).length;
  const working = pets.filter((pet) => pet.status === 'working').length;

  function startRename(pet: AgentPet) {
    setRenamingId(pet.id);
    setRenameValue(pet.name);
  }

  function finishRename(petId: string) {
    const name = renameValue.trim();
    if (name) hq.renamePet(petId, name);
    setRenamingId(null);
  }

  function onDrop(event: DragEvent<HTMLDivElement>, row: number, col: number) {
    event.preventDefault();
    const petId = event.dataTransfer.getData('text/plain') || draggedId;
    if (petId) hq.movePet(petId, row, col);
    setDraggedId(null);
  }

  function handleRenameKey(event: KeyboardEvent<HTMLInputElement>, petId: string) {
    if (event.key === 'Enter') finishRename(petId);
    if (event.key === 'Escape') setRenamingId(null);
  }

  return (
    <main className="office-scene" aria-label="Pixel HQ engineering office">
      <section className="office-wall" aria-label="Office wall">
        <div className={`office-window office-window-${phase}`} aria-label={`${phase} city view`}>
          <span className="window-skyline skyline-back" />
          <span className="window-skyline skyline-front" />
          <span className="window-sun" />
          <span className="window-label">{phase}</span>
        </div>

        <div className="office-clock" aria-label="Wall clock">
          <span className="clock-face">
            <span className="clock-hand clock-hand-hour" />
            <span className="clock-hand clock-hand-minute" />
          </span>
          <time>
            {new Intl.DateTimeFormat(undefined, {
              hour: '2-digit',
              minute: '2-digit',
              hour12: !state.use24HourClock,
            }).format(new Date())}
          </time>
        </div>

        <div className="office-stats-board" aria-label="Quota and stats">
          <strong>HQ / LIVE</strong>
          <span>HP <b>{Math.round(pets.length ? pets.reduce((n, pet) => n + pet.hp, 0) / pets.length : 0)}</b></span>
          <span>SP <b>{Math.round(pets.length ? pets.reduce((n, pet) => n + pet.sp, 0) / pets.length : 0)}</b></span>
          <span>SHIPPED <b>{shipped}</b></span>
          <span>ACTIVE <b>{working}</b></span>
        </div>

        <Plant stage={plant.stage} drooping={plant.drooping} />

        <div
          className={`office-server-rack${hq.routerStatus?.online ? ' is-online' : ' is-offline'}`}
          aria-label={`Server rack ${hq.routerStatus?.online ? 'online' : 'offline'}, ${hq.routerStatus?.providers.length ?? 0} providers`}
        >
          <strong>SERVER</strong>
          <span className="server-light" />
          <span className="server-light" />
          <span className="server-light" />
          <small>{hq.routerStatus?.online ? 'ONLINE' : 'OFFLINE'}</small>
          <small>{hq.routerStatus?.providers.length ?? 0} ROUTES</small>
        </div>

        <button
          type="button"
          className="office-water-cooler"
          onClick={hq.settleShippedPets}
          aria-label="Settle all shipped agents"
          title="Settle shipped agents"
        >
          <span className="cooler-bottle" />
          <span className="cooler-body" />
          <span className="cooler-tap" />
          <small>WATER</small>
        </button>

        <div className="office-wall-caption">
          <span>PIXEL HQ</span>
          <span>{spaces.map((space) => space.name).join(' / ') || 'No floor'}</span>
          <span>{needsAttention} NEED ATTENTION</span>
        </div>
      </section>

      <section className="office-floor" aria-label="Engineering desks">
        {spaces.map((space) => {
          const spacePets = pets.filter((pet) => pet.spaceId === space.id);
          return (
            <div className="office-space" key={space.id}>
              {allSpaces && <h2 className="office-space-title">{space.name}</h2>}
              <div className="office-desk-grid">
                {Array.from({ length: GRID_ROWS * GRID_COLS }, (_, index) => {
                  const row = Math.floor(index / GRID_COLS);
                  const col = index % GRID_COLS;
                  const pet = spacePets.find(
                    (candidate) => candidate.row === row && candidate.col === col,
                  );
                  const clash = pet ? clashes[pet.id] : undefined;
                  return (
                    <div
                      key={`${space.id}-${row}-${col}`}
                      className={`office-desk-cell${pet ? ' is-occupied' : ' is-empty'}${draggedId === pet?.id ? ' is-dragging' : ''}`}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => onDrop(event, row, col)}
                      aria-label={`Desk row ${row + 1}, column ${col + 1}${pet ? `: ${pet.name}` : ', empty'}`}
                    >
                      {pet ? (
                        <article
                          className={`office-desk-card${state.selectedPetId === pet.id ? ' is-focused' : ''}`}
                          draggable
                          onDragStart={(event) => {
                            setDraggedId(pet.id);
                            event.dataTransfer.setData('text/plain', pet.id);
                          }}
                          onDragEnd={() => setDraggedId(null)}
                        >
                          <button
                            type="button"
                            className="office-agent-focus"
                            onClick={() => hq.focusPet(pet.id)}
                            aria-label={`Focus ${pet.name}`}
                          >
                            <PixelSpriteSvg
                              species={pet.species}
                              status={deriveVisualPetStatus(pet, hq.nowMs || Date.now())}
                              customFigure={state.customFigures.find(
                                (figure) => figure.id === pet.customFigureId,
                              )}
                              subAgents={pet.subAgents}
                              helperBots={pet.helperBots}
                              className="office-agent-sprite"
                              label={`${pet.name}, ${pet.status}`}
                            />
                          </button>

                          <div className="office-nameplate" onDoubleClick={() => startRename(pet)}>
                            {renamingId === pet.id ? (
                              <input
                                autoFocus
                                value={renameValue}
                                aria-label="Agent name"
                                onChange={(event) => setRenameValue(event.target.value)}
                                onBlur={() => finishRename(pet.id)}
                                onKeyDown={(event) => handleRenameKey(event, pet.id)}
                              />
                            ) : (
                              <button
                                type="button"
                                onDoubleClick={() => startRename(pet)}
                                onClick={() => hq.focusPet(pet.id)}
                                title="Double-click to rename"
                              >
                                {pet.name}
                              </button>
                            )}
                          </div>

                          <div className="office-agent-meters">
                            <span>HP</span>
                            <PixelBar value={pet.hp} kind="hp" />
                            <span>SP</span>
                            <PixelBar value={pet.sp} kind="sp" />
                          </div>
                          <div
                            className={`office-paper-pile paper-${getPaperPileSeverity(pet.hp)}`}
                            aria-label={`${getPaperPileCount(pet.hp)} paper piles`}
                            title="Double-click when idle to compact context"
                            onDoubleClick={() => {
                              if (pet.status === 'idle' || pet.status === 'snooze' || pet.status === 'alarm') {
                                hq.compactPetById(pet.id);
                              }
                            }}
                          >
                            {Array.from({ length: getPaperPileCount(pet.hp) }, (_, pile) => (
                              <span key={pile} style={{ '--pile-index': pile } as React.CSSProperties} />
                            ))}
                          </div>

                          {getSpTier(pet.sp) !== 'ok' && (
                            <span className={`office-sp-warning tier-${getSpTier(pet.sp)}`}>
                              SP {getSpTier(pet.sp).toUpperCase()}
                            </span>
                          )}
                          {clash && (
                            <span
                              className={`office-clash-badge clash-${clash.type}`}
                              title={`${clash.type}: ${clash.file || 'shared worktree'}`}
                            >
                              <span className="office-clash-spark" />
                              clash: {clash.file || 'shared folder'}
                            </span>
                          )}
                          <button
                            type="button"
                            className="office-studio-button"
                            onClick={() => hq.setStudioPetId(pet.id)}
                            aria-label={`Open Pixel Figure Studio for ${pet.name}`}
                          >
                            FIGURE
                          </button>
                        </article>
                      ) : (
                        <span className="office-empty-desk" aria-hidden="true" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </section>
    </main>
  );
}

export default OfficeScene;
