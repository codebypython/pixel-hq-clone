'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { PixelAudioEngine } from '@/lib/music-engine';
import { useHQ } from '@/components/hq-provider';
import type {
  AmbientChannels,
  ChiptunePreset,
  YouTubeTrack,
} from '@/lib/types';

export interface LocalTrack {
  id: string;
  name: string;
  url: string;
}

interface MusicContextValue {
  engine: PixelAudioEngine;
  ambientChannels: AmbientChannels;
  setAmbientChannel: (channel: keyof AmbientChannels, volume: number) => void;
  chiptuneActive: boolean;
  setChiptuneActive: (active: boolean) => void;
  chiptunePreset: ChiptunePreset;
  setChiptunePreset: (preset: ChiptunePreset) => void;
  chiptuneVolume: number;
  setChiptuneVolume: (volume: number) => void;
  localTracks: LocalTrack[];
  addLocalTrack: (files: FileList | File[]) => void;
  removeLocalTrack: (id: string) => void;
  activeLocalId: string | null;
  setActiveLocalId: (id: string | null) => void;
  localPlaying: boolean;
  setLocalPlaying: (playing: boolean) => void;
  activeYouTubeId: string | null;
  setActiveYouTubeId: (id: string | null) => void;
  anyAudioPlaying: boolean;
  audioRef: RefObject<HTMLAudioElement | null>;
  youtubeTracks: YouTubeTrack[];
}

const MusicContext = createContext<MusicContextValue | null>(null);

export function MusicProvider({ children }: { children: ReactNode }) {
  const { state, updateState } = useHQ();
  const engineRef = useRef<PixelAudioEngine | null>(null);
  if (engineRef.current === null) engineRef.current = new PixelAudioEngine();
  const engine = engineRef.current;
  const audioRef = useRef<HTMLAudioElement>(null);
  const [chiptuneActive, setChiptuneActiveState] = useState(false);
  const [chiptunePreset, setChiptunePresetState] = useState<ChiptunePreset>(
    state.chiptunePreset,
  );
  const [chiptuneVolume, setChiptuneVolumeState] = useState(state.musicVolume);
  const [localTracks, setLocalTracks] = useState<LocalTrack[]>([]);
  const [activeLocalId, setActiveLocalIdState] = useState<string | null>(null);
  const [localPlaying, setLocalPlayingState] = useState(false);
  const [activeYouTubeId, setActiveYouTubeId] = useState<string | null>(null);

  const setChiptuneActive = useCallback((active: boolean) => {
    setChiptuneActiveState(active);
    if (active) {
      setActiveYouTubeId(null);
      setLocalPlayingState(false);
      void audioRef.current?.pause();
      engine.startChiptune(chiptunePreset, chiptuneVolume);
    } else {
      engine.stopChiptune();
    }
  }, [chiptunePreset, chiptuneVolume, engine]);

  const setChiptunePreset = useCallback((preset: ChiptunePreset) => {
    setChiptunePresetState(preset);
    updateState((current) => ({ ...current, chiptunePreset: preset }));
    if (chiptuneActive) engine.startChiptune(preset, chiptuneVolume);
  }, [chiptuneActive, chiptuneVolume, engine, updateState]);

  const setChiptuneVolume = useCallback((volume: number) => {
    const normalized = Math.max(0, Math.min(1, volume));
    setChiptuneVolumeState(normalized);
    engine.setChiptuneVolume(normalized);
    updateState((current) => ({ ...current, musicVolume: normalized }));
  }, [engine, updateState]);

  const setAmbientChannel = useCallback(
    (channel: keyof AmbientChannels, volume: number) => {
      const normalized = Math.max(0, Math.min(1, volume));
      const channels = { ...state.ambientChannels, [channel]: normalized };
      updateState((current) => ({ ...current, ambientChannels: channels }));
      engine.setAmbientChannel(channel, normalized);
    },
    [engine, state.ambientChannels, updateState],
  );

  const setActiveLocalId = useCallback((id: string | null) => {
    setActiveLocalIdState(id);
  }, []);

  const setLocalPlaying = useCallback((playing: boolean) => {
    setLocalPlayingState(playing);
    if (playing) {
      setChiptuneActiveState(false);
      engine.stopChiptune();
      setActiveYouTubeId(null);
      const audio = audioRef.current;
      if (audio) void audio.play().catch(() => setLocalPlayingState(false));
    } else {
      void audioRef.current?.pause();
    }
  }, [engine]);

  const addLocalTrack = useCallback((files: FileList | File[]) => {
    const created = Array.from(files).map((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      url: URL.createObjectURL(file),
    }));
    setLocalTracks((current) => [...current, ...created]);
    if (created[0]) setActiveLocalIdState(created[0].id);
  }, []);

  const removeLocalTrack = useCallback((id: string) => {
    setLocalTracks((current) => {
      const track = current.find((item) => item.id === id);
      if (track) URL.revokeObjectURL(track.url);
      return current.filter((item) => item.id !== id);
    });
    setActiveLocalIdState((current) => current === id ? null : current);
  }, []);

  useEffect(() => {
    engine.setAllAmbient(state.ambientChannels);
  }, [engine, state.ambientChannels]);

  useEffect(() => {
    if (!state.pomodoro.syncMusic || !state.pomodoro.running) return;
    if (state.pomodoro.mode !== 'focus') {
      setChiptuneActiveState(false);
      engine.stopChiptune();
      setLocalPlayingState(false);
      void audioRef.current?.pause();
      return;
    }
    if (!chiptuneActive && !localPlaying) {
      setChiptuneActiveState(true);
      engine.startChiptune(chiptunePreset, chiptuneVolume);
    }
  }, [
    state.pomodoro.running,
    state.pomodoro.mode,
    state.pomodoro.syncMusic,
    chiptuneActive,
    localPlaying,
    chiptunePreset,
    chiptuneVolume,
    engine,
  ]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const track = localTracks.find((item) => item.id === activeLocalId);
    audio.src = track?.url ?? '';
    if (localPlaying && track) void audio.play().catch(() => setLocalPlayingState(false));
  }, [activeLocalId, localTracks, localPlaying]);

  useEffect(() => () => {
    localTracks.forEach((track) => URL.revokeObjectURL(track.url));
    void engine.dispose();
  }, [engine, localTracks]);

  const value = useMemo<MusicContextValue>(() => ({
    engine,
    ambientChannels: state.ambientChannels,
    setAmbientChannel,
    chiptuneActive,
    setChiptuneActive,
    chiptunePreset,
    setChiptunePreset,
    chiptuneVolume,
    setChiptuneVolume,
    localTracks,
    addLocalTrack,
    removeLocalTrack,
    activeLocalId,
    setActiveLocalId,
    localPlaying,
    setLocalPlaying,
    activeYouTubeId,
    setActiveYouTubeId,
    anyAudioPlaying: chiptuneActive || localPlaying || activeYouTubeId !== null ||
      Object.values(state.ambientChannels).some((volume) => volume > 0),
    audioRef,
    youtubeTracks: state.youtubeTracks,
  }), [
    engine, state.ambientChannels, state.youtubeTracks, setAmbientChannel,
    chiptuneActive, setChiptuneActive, chiptunePreset, setChiptunePreset,
    chiptuneVolume, setChiptuneVolume, localTracks, addLocalTrack,
    removeLocalTrack, activeLocalId, setActiveLocalId, localPlaying,
    setLocalPlaying, activeYouTubeId,
  ]);

  return (
    <MusicContext.Provider value={value}>
      {children}
      <audio ref={audioRef} preload="metadata" />
    </MusicContext.Provider>
  );
}

export function useMusic(): MusicContextValue {
  const context = useContext(MusicContext);
  if (!context) throw new Error('useMusic must be used within a MusicProvider.');
  return context;
}
