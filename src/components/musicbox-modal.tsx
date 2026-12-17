'use client';

import { useMemo, useState, type DragEvent } from 'react';
import { useHQ } from '@/components/hq-provider';
import { useMusic } from '@/components/music-provider';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs';
import { CHIPTUNE_PRESETS } from '@/lib/music-engine';
import { buildYouTubeTrack, isSafeNoCookieEmbedUrl } from '@/lib/youtube';

const CHANNEL_LABELS: Record<string, string> = {
  rain: 'Rain',
  cafe: 'Café',
  ocean: 'Ocean',
  brown: 'Brown noise',
  keystrokes: 'Keystrokes',
};

export function MusicboxModal() {
  const { state, musicOpen, setMusicOpen, toggleSyncMusic, addYouTubeTrack, removeYouTubeTrack } = useHQ();
  const {
    ambientChannels,
    setAmbientChannel,
    chiptuneActive,
    setChiptuneActive,
    chiptunePreset,
    setChiptunePreset,
    chiptuneVolume,
    setChiptuneVolume,
    engine,
    localTracks,
    addLocalTrack,
    removeLocalTrack,
    activeLocalId,
    setActiveLocalId,
    localPlaying,
    setLocalPlaying,
    activeYouTubeId,
    setActiveYouTubeId,
    audioRef,
    youtubeTracks,
  } = useMusic();
  const [youtubeInput, setYoutubeInput] = useState('');
  const [youtubeError, setYoutubeError] = useState('');
  const [dragging, setDragging] = useState(false);

  const activeYoutubeTrack = useMemo(
    () => youtubeTracks.find((track) => track.id === activeYouTubeId) ?? null,
    [youtubeTracks, activeYouTubeId],
  );

  const selectYoutube = (id: string) => {
    setChiptuneActive(false);
    setLocalPlaying(false);
    setActiveYouTubeId(id);
  };

  const handleFiles = (files: FileList | File[]) => {
    const audioFiles = Array.from(files).filter((file) => file.type.startsWith('audio/'));
    if (audioFiles.length) addLocalTrack(audioFiles);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    handleFiles(event.dataTransfer.files);
  };

  const playLocal = (id: string) => {
    setActiveYouTubeId(null);
    setChiptuneActive(false);
    setActiveLocalId(id);
    setLocalPlaying(true);
  };

  const moveLocal = (direction: -1 | 1) => {
    if (!localTracks.length) return;
    const index = localTracks.findIndex((track) => track.id === activeLocalId);
    const next = (index + direction + localTracks.length) % localTracks.length;
    playLocal(localTracks[next]!.id);
  };

  const submitYoutube = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const result = buildYouTubeTrack(youtubeInput);
    if (!result.ok) {
      setYoutubeError('Nhập URL YouTube hợp lệ hoặc ID gồm 11 ký tự.');
      return;
    }
    addYouTubeTrack(result.track);
    setYoutubeInput('');
    setYoutubeError('');
    selectYoutube(result.track.id);
  };

  return (
    <Dialog open={musicOpen} onOpenChange={setMusicOpen}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Music box</DialogTitle>
          <DialogDescription>Âm thanh nền cho phiên tập trung của bạn.</DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="ambient" className="mt-4">
          <TabsList aria-label="Nguồn nhạc">
            <TabsTrigger value="ambient">Ambient &amp; 8-bit Synth</TabsTrigger>
            <TabsTrigger value="local">Nhạc cục bộ (MP3/WAV/OGG)</TabsTrigger>
            <TabsTrigger value="youtube">YouTube Lo-fi</TabsTrigger>
          </TabsList>

          <TabsContent value="ambient">
            <section className="space-y-4">
              <h3 className="font-semibold text-ink">Ambient channels</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {(Object.keys(CHANNEL_LABELS) as Array<keyof typeof ambientChannels>).map((channel) => (
                  <label key={channel} className="rounded-lg border border-border bg-surface p-3">
                    <span className="mb-2 flex justify-between text-sm text-ink">
                      <span>{CHANNEL_LABELS[channel]}</span>
                      <span>{Math.round(ambientChannels[channel] * 100)}%</span>
                    </span>
                    <input
                      aria-label={`${CHANNEL_LABELS[channel]} volume`}
                      className="w-full accent-accent"
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={ambientChannels[channel]}
                      onChange={(event) => setAmbientChannel(channel, Number(event.target.value))}
                    />
                  </label>
                ))}
              </div>

              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-ink">8-bit Chiptune Lo-fi</h3>
                <button
                  type="button"
                  className="rounded-md border border-border px-3 py-2 text-sm text-ink hover:bg-elevated"
                  onClick={() => {
                    setChiptuneActive(false);
                    engine.stopAll();
                  }}
                >
                  Stop All
                </button>
              </div>
              <div className="grid gap-3 md:grid-cols-3">
                {CHIPTUNE_PRESETS.map((preset) => (
                  <article key={preset.id} className="rounded-lg border border-border bg-surface p-3">
                    <h4 className="font-medium text-ink">{preset.name}</h4>
                    <p className="mt-1 min-h-10 text-sm text-muted">{preset.description}</p>
                    <p className="mb-3 text-xs text-muted">{preset.bpm} BPM</p>
                    <button
                      type="button"
                      className="rounded-md border border-border px-3 py-1.5 text-sm text-ink hover:bg-elevated"
                      aria-pressed={chiptuneActive && chiptunePreset === preset.id}
                      onClick={() => {
                        setActiveYouTubeId(null);
                        setLocalPlaying(false);
                        if (chiptuneActive && chiptunePreset === preset.id) {
                          setChiptuneActive(false);
                        } else {
                          setChiptunePreset(preset.id);
                          setChiptuneActive(true);
                        }
                      }}
                    >
                      {chiptuneActive && chiptunePreset === preset.id ? 'Stop' : 'Play'}
                    </button>
                  </article>
                ))}
              </div>
              <label className="block text-sm text-ink">
                Chiptune volume
                <input
                  aria-label="Chiptune volume"
                  className="mt-2 w-full accent-accent"
                  type="range"
                  min="0"
                  max="1"
                  step="0.01"
                  value={chiptuneVolume}
                  onChange={(event) => setChiptuneVolume(Number(event.target.value))}
                />
              </label>
            </section>
          </TabsContent>

          <TabsContent value="local">
            <section className="space-y-4">
              <div
                className={`rounded-lg border border-dashed p-6 text-center ${dragging ? 'border-accent bg-elevated' : 'border-border'}`}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
              >
                <p className="mb-3 text-sm text-muted">Thả tệp âm thanh vào đây hoặc chọn tệp từ thiết bị.</p>
                <input
                  aria-label="Chọn tệp âm thanh"
                  accept="audio/*"
                  multiple
                  type="file"
                  onChange={(event) => {
                    if (event.target.files) handleFiles(event.target.files);
                    event.currentTarget.value = '';
                  }}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="rounded-md border border-border px-3 py-2 text-sm text-ink" disabled={!localTracks.length} onClick={() => moveLocal(-1)}>Prev</button>
                <button
                  type="button"
                  className="rounded-md border border-border px-3 py-2 text-sm text-ink"
                  disabled={!activeLocalId}
                  onClick={() => setLocalPlaying(!localPlaying)}
                >
                  {localPlaying ? 'Pause' : 'Play'}
                </button>
                <button type="button" className="rounded-md border border-border px-3 py-2 text-sm text-ink" disabled={!localTracks.length} onClick={() => moveLocal(1)}>Next</button>
                <audio ref={audioRef} className="sr-only" controls />
              </div>
              {localTracks.length ? (
                <ul className="max-h-56 space-y-2 overflow-y-auto">
                  {localTracks.map((track) => (
                    <li key={track.id} className="flex items-center justify-between gap-3 rounded-md border border-border p-3">
                      <button type="button" className="min-w-0 flex-1 truncate text-left text-sm text-ink" onClick={() => playLocal(track.id)}>
                        {track.name}{activeLocalId === track.id && localPlaying ? ' · Playing' : ''}
                      </button>
                      <button
                        type="button"
                        className="text-sm text-muted hover:text-ink"
                        aria-label={`Remove ${track.name}`}
                        onClick={() => {
                          if (activeLocalId === track.id) setLocalPlaying(false);
                          removeLocalTrack(track.id);
                        }}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-muted">Playlist trống.</p>}
            </section>
          </TabsContent>

          <TabsContent value="youtube">
            <section className="space-y-4">
              <form className="flex flex-col gap-2 sm:flex-row" onSubmit={submitYoutube}>
                <label className="sr-only" htmlFor="youtube-url">YouTube URL hoặc video ID</label>
                <input
                  id="youtube-url"
                  className="min-w-0 flex-1 rounded-md border border-border bg-surface px-3 py-2 text-sm text-ink"
                  placeholder="Dán URL hoặc ID YouTube 11 ký tự"
                  value={youtubeInput}
                  onChange={(event) => setYoutubeInput(event.target.value)}
                />
                <button className="rounded-md border border-border px-4 py-2 text-sm text-ink hover:bg-elevated" type="submit">Add track</button>
              </form>
              {youtubeError && <p role="alert" className="text-sm text-danger">{youtubeError}</p>}
              <ul className="space-y-2">
                {youtubeTracks.map((track) => (
                  <li key={track.id} className="flex items-center gap-2 rounded-md border border-border p-3">
                    <button type="button" className="min-w-0 flex-1 truncate text-left text-sm text-ink" onClick={() => selectYoutube(track.id)}>
                      {track.title}{activeYouTubeId === track.id ? ' · Playing' : ''}
                    </button>
                    <button type="button" className="text-sm text-muted hover:text-ink" aria-label={`Remove ${track.title}`} onClick={() => {
                      if (activeYouTubeId === track.id) setActiveYouTubeId(null);
                      removeYouTubeTrack(track.id);
                    }}>Remove</button>
                  </li>
                ))}
              </ul>
              {activeYoutubeTrack && isSafeNoCookieEmbedUrl(activeYoutubeTrack.embedUrl) && (
                <div className="aspect-video overflow-hidden rounded-lg border border-border">
                  <iframe
                    className="h-full w-full"
                    src={activeYoutubeTrack.embedUrl}
                    title={activeYoutubeTrack.title}
                    allow="autoplay; encrypted-media; picture-in-picture"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                  />
                </div>
              )}
            </section>
          </TabsContent>
        </Tabs>

        <footer className="mt-5 border-t border-border pt-4">
          <label className="flex items-center gap-2 text-sm text-ink">
            <input type="checkbox" checked={state.pomodoro.syncMusic} onChange={toggleSyncMusic} />
            Đồng bộ Pomodoro (tự tạm dừng khi nghỉ)
          </label>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

export default MusicboxModal;
