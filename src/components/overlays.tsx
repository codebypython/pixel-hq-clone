'use client';

import { useHQ } from '@/components/hq-provider';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { SPECIES_META } from '@/lib/pixel-sprites';
import type { PetSpecies } from '@/lib/types';

const species = Object.keys(SPECIES_META) as PetSpecies[];

export function HQOverlays() {
  const {
    state, setActiveSpace, floorSwitcherOpen, setFloorSwitcherOpen,
    hotkeysOpen, setHotkeysOpen, hireOpen, setHireOpen, hireAgent, toast,
  } = useHQ();

  return (
    <>
      <Dialog open={floorSwitcherOpen} onOpenChange={setFloorSwitcherOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Switch floor</DialogTitle><DialogDescription>Choose a workspace floor. Shortcut: Ctrl+`.</DialogDescription></DialogHeader>
          <div className="mt-4 grid gap-2">
            {state.spaces.map((space) => (
              <button key={space.id} type="button" className={`rounded-md border px-3 py-3 text-left ${space.id === state.activeSpaceId ? 'border-accent bg-accent/10' : 'border-border hover:bg-muted'}`} onClick={() => { setActiveSpace(space.id); setFloorSwitcherOpen(false); }}>
                <span className="block font-medium text-ink">{space.name}</span><span className="text-xs text-muted">{space.activeBranch}</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={hotkeysOpen} onOpenChange={setHotkeysOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Keyboard shortcuts</DialogTitle><DialogDescription>Quick actions for Pixel HQ.</DialogDescription></DialogHeader>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-4"><dt>Open MusicBox</dt><dd><kbd>Ctrl+Shift+M</kbd></dd></div>
            <div className="flex justify-between gap-4"><dt>Switch floor</dt><dd><kbd>Ctrl+`</kbd></dd></div>
            <div className="flex justify-between gap-4"><dt>Show shortcuts</dt><dd><kbd>?</kbd></dd></div>
          </dl>
        </DialogContent>
      </Dialog>

      <Dialog open={hireOpen} onOpenChange={setHireOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Hire agent into worktree</DialogTitle><DialogDescription>Add an agent to the active floor.</DialogDescription></DialogHeader>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {species.map((kind) => (
              <button key={kind} type="button" className="rounded-md border border-border p-3 text-left hover:bg-muted" onClick={() => { hireAgent(kind); setHireOpen(false); }}>
                <span className="block font-semibold text-ink">{SPECIES_META[kind].label}</span>
                <span className="text-xs text-muted">{SPECIES_META[kind].defaultRole}</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {toast && (
        <div role={toast.type === 'error' ? 'alert' : 'status'} className={`fixed bottom-12 right-4 z-[100] max-w-sm rounded-lg border bg-surface px-4 py-3 text-sm shadow-lg ${toast.type === 'error' ? 'border-destructive text-destructive' : 'border-border text-ink'}`}>
          {toast.message}
        </div>
      )}
    </>
  );
}

export default HQOverlays;
