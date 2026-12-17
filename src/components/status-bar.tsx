'use client';

import {
  CircleDot,
  Headphones,
  Pause,
  Play,
  RefreshCw,
  Radio,
  Volume2,
} from 'lucide-react';
import { useMemo } from 'react';
import { getNeedsYouQueue } from '@/lib/office-engine';
import { useHQ } from './hq-provider';
import { useMusic } from './music-provider';

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${remainder.toString().padStart(2, '0')}`;
}

export function StatusBar() {
  const {
    state,
    routerStatus,
    refreshRouterStatus,
    focusPet,
    setActiveSpace,
    setMusicOpen,
  } = useHQ();
  const {
    anyAudioPlaying,
    ambientChannels,
    setAmbientChannel,
    chiptuneActive,
    setChiptuneActive,
    activeLocalId,
    localTracks,
    localPlaying,
    setLocalPlaying,
  } = useMusic();

  const needsQueue = useMemo(
    () => getNeedsYouQueue(state.pets),
    [state.pets],
  );
  const activeSpace = state.spaces.find((space) => space.id === state.activeSpaceId);
  const activeTrack = localTracks.find((track) => track.id === activeLocalId);
  const onlineCount = state.pets.filter((pet) => pet.status !== 'idle').length;
  const routerOnline = routerStatus?.online ?? false;
  const routerTotal = routerStatus?.providers.length ?? 0;

  const focusNextNeed = () => {
    const next = needsQueue[0];
    if (next) {
      setActiveSpace(next.spaceId);
      focusPet(next.id);
    }
  };

  const toggleAudio = () => {
    if (anyAudioPlaying) {
      setChiptuneActive(false);
      setLocalPlaying(false);
      (Object.keys(ambientChannels) as Array<keyof typeof ambientChannels>).forEach((ch) => {
        if (ambientChannels[ch] > 0) setAmbientChannel(ch, 0);
      });
      return;
    }
    if (activeLocalId) {
      setLocalPlaying(true);
    } else {
      setChiptuneActive(true);
    }
  };

  return (
    <footer className="flex min-h-[32px] w-full min-w-0 flex-wrap items-center gap-1.5 border-t border-border bg-card px-2 py-1 text-[11px] text-muted-foreground sm:gap-2">
      <div className="flex items-center gap-1.5 rounded-md px-1.5 py-0.5">
        <span className={`size-2 rounded-full ${routerOnline ? 'bg-primary' : 'bg-destructive'}`} />
        <span className="font-mono">
          {routerOnline ? `9Router Live · Online ${onlineCount}/${routerTotal}` : 'Offline Demo'}
        </span>
        <button
          type="button"
          className="rounded p-0.5 hover:bg-muted hover:text-foreground"
          aria-label="Refresh router status"
          onClick={() => void refreshRouterStatus()}
        >
          <RefreshCw className="size-3.5" strokeWidth={1.5} />
        </button>
      </div>

      <button
        type="button"
        className={`rounded-md border px-2 py-0.5 font-mono ${needsQueue.length > 0 ? 'border-destructive/40 bg-destructive/10 text-destructive' : 'border-border'}`}
        onClick={focusNextNeed}
      >
        {needsQueue.length} need you
      </button>

      <button
        type="button"
        className="max-w-[180px] truncate rounded-md border border-border px-2 py-0.5 hover:bg-muted hover:text-foreground"
        onClick={() => activeSpace && setActiveSpace(activeSpace.id)}
        title={activeSpace ? `${activeSpace.name} · ${activeSpace.activeBranch}` : 'No active space'}
      >
        <span className="truncate">
          {activeSpace?.name ?? 'No space'} · {activeSpace?.activeBranch ?? 'main'}
        </span>
      </button>

      <span className="flex items-center gap-1 rounded-md border border-border px-2 py-0.5 font-mono">
        <CircleDot className="size-3" strokeWidth={1.5} />
        {formatTime(state.pomodoro.remainingSeconds)}
      </span>

      <div className="ml-auto flex min-w-0 items-center gap-1">
        <button
          type="button"
          className="flex min-w-0 max-w-[150px] items-center gap-1 rounded-md border border-border px-2 py-0.5 hover:bg-muted hover:text-foreground"
          aria-label="Open Pixel MusicBox"
          title={activeTrack?.name ?? 'Pixel MusicBox'}
          onClick={() => setMusicOpen(true)}
        >
          <Volume2 className="size-3.5 shrink-0" strokeWidth={1.5} />
          <span className="truncate">{activeTrack?.name ?? 'Pixel MusicBox'}</span>
        </button>
        <button
          type="button"
          className="flex items-center gap-1 rounded-md border border-border px-2 py-0.5 hover:bg-muted hover:text-foreground"
          aria-label="Toggle music"
          title="Boombox · Ctrl+Shift+M"
          onClick={toggleAudio}
        >
          {anyAudioPlaying ? (
            <Pause className="size-3.5" strokeWidth={1.5} />
          ) : (
            <Play className="size-3.5" strokeWidth={1.5} />
          )}
          <span className="hidden font-mono sm:inline">Ctrl+Shift+M</span>
        </button>
        {anyAudioPlaying && (
          <span className="flex h-4 items-end gap-0.5 px-1" aria-label="Audio playing">
            {[2, 3, 4, 3, 2].map((height, index) => (
              <span
                key={index}
                className="px-eq-bar w-0.5 animate-pulse bg-primary"
                style={{
                  height: `${height * 3}px`,
                  animationDelay: `${index * 100}ms`,
                }}
              />
            ))}
          </span>
        )}
        <Radio className="hidden size-3.5 text-primary sm:block" strokeWidth={1.5} />
        <Headphones className="hidden size-3.5 sm:block" strokeWidth={1.5} />
      </div>
    </footer>
  );
}

export default StatusBar;
