'use client';

import {
  Bell,
  BriefcaseBusiness,
  ChevronDown,
  Command,
  Grid2X2,
  Laptop,
  Menu,
  MonitorCog,
  Moon,
  Palette,
  Plus,
  Search,
  Settings2,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Users,
  X,
} from 'lucide-react';
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { getNeedsYouQueue } from '@/lib/office-engine';
import type { AgentPet, PixelHQState } from '@/lib/types';
import { useHQ } from './hq-provider';

const petStatusClasses: Record<AgentPet['status'], string> = {
  working: 'bg-primary',
  'needs-you': 'bg-destructive',
  shipped: 'bg-accent',
  idle: 'bg-muted-foreground',
  snooze: 'bg-secondary-foreground',
  alarm: 'bg-destructive',
};

export function MetroSpaces({ onCloseMobile }: { onCloseMobile?: () => void } = {}) {
  const {
    state,
    focusPet,
    setActiveSpace,
    setActiveTab,
    toggleAllSpaces,
    setFloorSwitcherOpen,
    setHireOpen,
    setHotkeysOpen,
  } = useHQ();

  const [query, setQuery] = useState('');
  const [needsOpen, setNeedsOpen] = useState(false);
  const needsRef = useRef<HTMLDivElement>(null);

  const needsQueue = useMemo(
    () => getNeedsYouQueue(state.pets),
    [state.pets],
  );

  const showAllSpaces =
    (state as PixelHQState & { showAllSpaces?: boolean }).showAllSpaces ?? false;

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!needsRef.current?.contains(event.target as Node)) {
        setNeedsOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = query.trim().toLowerCase();
    if (!normalized) return;

    const match = state.pets.find((pet) =>
      [pet.name, pet.species, pet.roleTitle].some((value) =>
        value.toLowerCase().includes(normalized),
      ),
    );

    if (match) {
      setActiveSpace(match.spaceId);
      focusPet(match.id);
      setQuery('');
    }
  };

  const openPet = (pet: AgentPet) => {
    setActiveSpace(pet.spaceId);
    focusPet(pet.id);
    setNeedsOpen(false);
  };

  return (
      <aside className="flex h-full w-[min(86vw,280px)] shrink-0 flex-col overflow-y-auto border-r border-border bg-card p-3 lg:w-72">
        <header className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 border border-primary bg-primary/10 px-2 py-1 font-mono text-xs font-bold uppercase tracking-wider text-primary">
                <Command className="size-3" strokeWidth={1.5} />
                Pixel HQ
              </span>
              <span className="rounded-full bg-muted/20 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                LIVE
              </span>
            </div>
            <p className="mt-2 truncate text-xs text-muted-foreground">
              Nguyen Trung Kien
            </p>
          </div>
          {onCloseMobile && (
            <button
              type="button"
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted/20 hover:text-foreground lg:hidden"
              aria-label="Close office sidebar"
              onClick={onCloseMobile}
            >
              <X className="size-4" strokeWidth={1.5} />
            </button>
          )}
        </header>

        <div className="mt-3 grid grid-cols-4 gap-1">
          <button
            type="button"
            className="flex min-h-9 items-center justify-center rounded-md border border-border text-sm hover:bg-muted/20"
            aria-label="Open hotkeys"
            onClick={() => {
              onCloseMobile?.();
              setHotkeysOpen(true);
            }}
          >
            ?
          </button>
          <button
            type="button"
            className="flex min-h-9 items-center justify-center rounded-md border border-border text-xs hover:bg-muted/20"
            aria-label="Open floor switcher"
            onClick={() => {
              onCloseMobile?.();
              setFloorSwitcherOpen(true);
            }}
          >
            <span className="font-mono">{'Ctrl+`'}</span>
          </button>
          <button
            type="button"
            className="flex min-h-9 items-center justify-center rounded-md border border-border hover:bg-muted/20"
            aria-label="Hire agent"
            onClick={() => {
              onCloseMobile?.();
              setHireOpen(true);
            }}
          >
            <Plus className="size-4" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            className="flex min-h-9 items-center justify-center rounded-md border border-border hover:bg-muted/20"
            aria-label="Open studio settings"
            onClick={() => {
              setActiveTab('studio');
              onCloseMobile?.();
            }}
          >
            <Palette className="size-4" strokeWidth={1.5} />
          </button>
        </div>

        <form className="mt-3" onSubmit={submitSearch}>
          <label className="sr-only" htmlFor="staff-search">
            Find staff
          </label>
          <div className="flex items-center gap-2 rounded-md border border-input bg-background px-2.5">
            <Search className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} />
            <input
              id="staff-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find staff"
              className="min-w-0 flex-1 bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground"
            />
            <kbd className="hidden rounded border border-border px-1 font-mono text-[10px] text-muted-foreground sm:inline">
              Enter
            </kbd>
          </div>
        </form>

        <div className="relative mt-3" ref={needsRef}>
          <button
            type="button"
            className="flex w-full items-center justify-between rounded-md border border-border bg-background px-3 py-2 text-left text-sm hover:bg-muted"
            aria-expanded={needsOpen}
            onClick={() => setNeedsOpen((current) => !current)}
          >
            <span className="flex items-center gap-2">
              <Bell className="size-4 text-destructive" strokeWidth={1.5} />
              Needs You
            </span>
            {needsQueue.length > 0 && (
              <span className="rounded-full bg-destructive px-1.5 py-0.5 font-mono text-[10px] text-destructive-foreground">
                {needsQueue.length}
              </span>
            )}
          </button>
          {needsOpen && (
            <div className="absolute left-0 right-0 top-full z-50 mt-2 rounded-md border border-border bg-popover p-2 shadow-lg">
              <p className="px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Waiting for attention
              </p>
              {needsQueue.length === 0 ? (
                <p className="px-2 py-3 text-xs text-muted-foreground">
                  Everyone is clear.
                </p>
              ) : (
                needsQueue.map((pet) => (
                  <button
                    type="button"
                    key={pet.id}
                    className="flex w-full items-center gap-2 rounded px-2 py-2 text-left hover:bg-muted"
                    onClick={() => openPet(pet)}
                  >
                    <span className={`size-2 rounded-full ${petStatusClasses[pet.status]}`} />
                    <span className="min-w-0">
                      <span className="block truncate text-sm">{pet.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {pet.roleTitle}
                      </span>
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div className="mt-5 min-h-0 flex-1 overflow-y-auto">
          <div className="mb-2 flex items-center justify-between">
            <p className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Metro Lines & Spaces
            </p>
            <button
              type="button"
              className={`rounded p-1.5 ${showAllSpaces ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-muted'}`}
              aria-label="Toggle all spaces"
              aria-pressed={showAllSpaces}
              onClick={toggleAllSpaces}
            >
              <Grid2X2 className="size-4" strokeWidth={1.5} />
            </button>
          </div>

          <div className="space-y-4">
            {state.metroLines.map((line) => {
              const floors = state.spaces.filter((space) => space.lineId === line.id);
              return (
                <section key={line.id}>
                  <div className="mb-1 flex items-center gap-2 px-1">
                    {line.id === 'this-computer' ? (
                      <Laptop className="size-3.5 text-muted-foreground" strokeWidth={1.5} />
                    ) : (
                      <MonitorCog className="size-3.5 text-muted-foreground" strokeWidth={1.5} />
                    )}
                    <span className="font-mono text-[10px] font-bold uppercase text-muted-foreground">
                      {line.name}
                    </span>
                    <span
                      className={`ml-auto size-2 rounded-full ${line.isOnline ? 'bg-primary' : 'bg-muted-foreground'}`}
                      title={line.isOnline ? 'Online' : 'Offline'}
                    />
                  </div>
                  <div className="space-y-1">
                    {floors.map((floor) => {
                      const floorPets = state.pets.filter((pet) => pet.spaceId === floor.id);
                      const active = state.activeSpaceId === floor.id;
                      return (
                        <button
                          type="button"
                          key={floor.id}
                          className={`flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left ${active ? 'bg-primary/10 text-primary ring-1 ring-primary/30' : 'hover:bg-muted'}`}
                          onClick={() => setActiveSpace(floor.id)}
                        >
                          <span className="flex min-w-0 flex-1 items-center gap-2">
                            <span className="truncate text-sm">{floor.name}</span>
                            <span className="ml-auto flex shrink-0 -space-x-1">
                              {floorPets.slice(0, 4).map((pet) => (
                                <span
                                  key={pet.id}
                                  className={`size-2.5 rounded-full border border-card ${petStatusClasses[pet.status]}`}
                                  title={`${pet.name}: ${pet.status}`}
                                />
                              ))}
                            </span>
                          </span>
                          {active && <ChevronDown className="size-3.5" strokeWidth={1.5} />}
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </div>

        <footer className="mt-3 border-t border-border pt-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Users className="size-3.5" strokeWidth={1.5} />
            <span>{state.pets.length} staff online</span>
            <Settings2 className="ml-auto size-3.5" strokeWidth={1.5} />
          </div>
        </footer>
      </aside>
  );
}

export default MetroSpaces;
