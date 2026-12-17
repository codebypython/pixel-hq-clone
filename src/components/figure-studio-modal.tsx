'use client';

import { useMemo, useRef, useState, type PointerEvent } from 'react';
import { useHQ } from '@/components/hq-provider';
import { PixelSpriteSvg } from '@/components/pixel-sprite-svg';
import {
  cloneGrid,
  DEFAULT_SPRITES,
  mirrorGridHorizontal,
  PIXEL_PALETTE_VARS,
  SPECIES_META,
} from '@/lib/pixel-sprites';
import { exportBackupV1 } from '@/lib/storage';
import type { CustomFigure, PixelColorKey, PixelGrid, ThemeId } from '@/lib/types';

const palette = Object.keys(PIXEL_PALETTE_VARS) as Exclude<PixelColorKey, 'transparent'>[];
const themes: Array<{ id: ThemeId; name: string; note: string }> = [
  { id: 'mocha', name: 'Catppuccin Mocha', note: 'Soft, warm dark tones' },
  { id: 'light', name: 'Daylight Light', note: 'Bright and focused' },
  { id: 'nord', name: 'Nord', note: 'Cool arctic palette' },
  { id: 'gruvbox', name: 'Gruvbox', note: 'Earthy retro contrast' },
];

export function FigureStudioPane() {
  const { state, saveCustomFigure, setTheme, importBackupJson, resetToDefault, notify, studioPetId } = useHQ();
  const initialPet = state.pets.find((pet) => pet.id === studioPetId) ?? state.pets.find((pet) => pet.id === state.selectedPetId) ?? state.pets[0];
  const [petId, setPetId] = useState(initialPet?.id ?? '');
  const pet = state.pets.find((item) => item.id === petId);
  const figure = pet?.customFigureId
    ? state.customFigures.find((item) => item.id === pet.customFigureId)
    : undefined;
  const [grid, setGrid] = useState<PixelGrid>(() => cloneGrid(figure?.grid ?? DEFAULT_SPRITES[pet?.species ?? 'claude']));
  const [color, setColor] = useState<PixelColorKey>('crab');
  const [paste, setPaste] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const figureId = useMemo(() => figure?.id ?? `figure-${pet?.id ?? 'new'}`, [figure?.id, pet?.id]);

  function choosePet(id: string) {
    setPetId(id);
    const selected = state.pets.find((item) => item.id === id);
    const custom = selected?.customFigureId
      ? state.customFigures.find((item) => item.id === selected.customFigureId)
      : undefined;
    setGrid(cloneGrid(custom?.grid ?? DEFAULT_SPRITES[selected?.species ?? 'claude']));
  }

  function paint(row: number, col: number) {
    setGrid((current) => {
      const next = cloneGrid(current);
      next[row]![col] = color;
      return next;
    });
  }

  function saveFigure() {
    if (!pet) {
      notify('Select a pet before saving a figure.', 'error');
      return;
    }
    const custom: CustomFigure = {
      id: figureId,
      name: `${pet.name} figure`,
      species: pet.species,
      grid: cloneGrid(grid),
      updatedAt: new Date().toISOString(),
    };
    saveCustomFigure(custom, pet.id);
    notify('Figure saved to pet.', 'success');
  }

  function exportJson() {
    try {
      const payload = exportBackupV1(state);
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'pixel-hq-backup-v1.json';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('Backup JSON exported.', 'success');
    } catch {
      notify('Unable to export backup.', 'error');
    }
  }

  function importText(raw: string) {
    if (importBackupJson(raw)) setPaste('');
  }

  function onPointerPaint(event: PointerEvent<HTMLButtonElement>, row: number, col: number) {
    if (event.buttons === 1) paint(row, col);
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-3 py-4 sm:px-5">
      <section className="rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">Pixel Studio</p>
            <h1 className="mt-1 text-xl font-semibold text-ink">Figure workshop</h1>
            <p className="mt-1 text-sm text-muted">Paint a 16 × 16 sprite and attach it to a pet.</p>
          </div>
          <label className="text-sm text-muted">
            Target pet
            <select className="field ml-2" value={petId} onChange={(event) => choosePet(event.target.value)}>
              {state.pets.map((item) => <option key={item.id} value={item.id}>{item.name} · {SPECIES_META[item.species].label}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_220px]">
          <div
            className="mx-auto grid aspect-square w-full max-w-[min(80vw,360px)] gap-px border border-border bg-border p-px"
            style={{ gridTemplateColumns: 'repeat(16, minmax(0, 1fr))' }}
            aria-label="16 by 16 pixel canvas"
          >
            {grid.map((row, y) => row.map((pixel, x) => (
              <button
                key={`${y}-${x}`}
                type="button"
                aria-label={`Row ${y + 1}, column ${x + 1}, ${pixel}`}
                className="aspect-square min-w-0 bg-surface"
                style={{ backgroundColor: pixel === 'transparent' ? undefined : PIXEL_PALETTE_VARS[pixel] }}
                onPointerDown={(event) => { event.preventDefault(); paint(y, x); }}
                onPointerEnter={(event) => onPointerPaint(event, y, x)}
              />
            )))}
          </div>
          <aside className="space-y-4">
            <div>
              <h2 className="mb-2 text-sm font-semibold text-ink">Palette</h2>
              <div className="grid grid-cols-5 gap-2">
                <button type="button" aria-label="Transparent eraser" aria-pressed={color === 'transparent'} className="aspect-square rounded border border-border bg-[linear-gradient(45deg,var(--color-muted)_25%,transparent_25%,transparent_75%,var(--color-muted)_75%)]" onClick={() => setColor('transparent')} />
                {palette.map((key) => (
                  <button key={key} type="button" aria-label={key} aria-pressed={color === key} className="aspect-square rounded border border-border" style={{ backgroundColor: PIXEL_PALETTE_VARS[key] }} onClick={() => setColor(key)} />
                ))}
              </div>
            </div>
            {pet && <div className="flex items-center gap-3 rounded-lg border border-border p-3"><PixelSpriteSvg species={pet.species} status={pet.status} className="size-12" /><span className="text-sm text-ink">{pet.name}</span></div>}
            <div className="grid gap-2">
              <button className="rounded-md border border-border px-3 py-2 text-sm text-ink hover:bg-muted" type="button" onClick={() => setGrid((current) => mirrorGridHorizontal(current))}>Mirror Horizontal</button>
              <button className="rounded-md border border-border px-3 py-2 text-sm text-ink hover:bg-muted" type="button" onClick={() => pet && setGrid(cloneGrid(DEFAULT_SPRITES[pet.species]))}>Reset to Species Template</button>
              <button className="rounded-md bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground" type="button" onClick={saveFigure}>Save to Pet</button>
            </div>
          </aside>
        </div>
      </section>

      <section className="rounded-xl border border-border bg-surface p-4">
        <h2 className="text-lg font-semibold text-ink">Theme personalization</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {themes.map((theme) => (
            <button key={theme.id} type="button" aria-pressed={state.theme === theme.id} onClick={() => setTheme(theme.id)} className={`rounded-lg border p-4 text-left ${state.theme === theme.id ? 'border-accent bg-accent/10' : 'border-border hover:bg-muted'}`}>
              <span className="block font-semibold text-ink">{theme.name}</span>
              <span className="mt-1 block text-xs text-muted">{theme.note}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-border bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><h2 className="text-lg font-semibold text-ink">Backup &amp; restore</h2><p className="text-sm text-muted">Export or restore a validated Backup JSON v1 workspace.</p></div>
          <button type="button" className="rounded-md bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground" onClick={exportJson}>Export JSON</button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <input ref={fileRef} className="sr-only" type="file" accept=".json,application/json" onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) void file.text().then(importText);
            event.currentTarget.value = '';
          }} />
          <button className="rounded-md border border-border px-3 py-2 text-sm text-ink" type="button" onClick={() => fileRef.current?.click()}>Import JSON file</button>
          <button className="rounded-md border border-destructive px-3 py-2 text-sm text-destructive" type="button" onClick={resetToDefault}>Reset to Default</button>
        </div>
        <label className="mt-4 block text-sm font-medium text-ink" htmlFor="backup-json">Or paste JSON</label>
        <textarea id="backup-json" className="field mt-2 min-h-28 w-full font-mono text-xs" value={paste} onChange={(event) => setPaste(event.target.value)} placeholder="Paste a Backup JSON v1 payload" />
        <button className="mt-2 rounded-md border border-border px-3 py-2 text-sm text-ink disabled:opacity-50" type="button" disabled={!paste.trim()} onClick={() => importText(paste)}>Import pasted JSON</button>
      </section>
    </main>
  );
}

export default FigureStudioPane;
