'use client';

import { useEffect, useState } from 'react';
import { DeskChatPane } from '@/components/desk-chat-pane';
import { FigureStudioPane } from '@/components/figure-studio-modal';
import { HQOverlays } from '@/components/overlays';
import { HQTabs } from '@/components/hq-tabs';
import { HQProvider, useHQ } from '@/components/hq-provider';
import { ITWorkspacePane } from '@/components/it-workspace-pane';
import { MetroSpaces } from '@/components/metro-spaces';
import { MusicboxModal } from '@/components/musicbox-modal';
import { MusicProvider } from '@/components/music-provider';
import { OfficeScene } from '@/components/office-scene';
import { StatusBar } from '@/components/status-bar';
import { StudyPomodoroPane } from '@/components/study-pomodoro-pane';

function Workspace() {
  const { state, hydrated, musicOpen, setMusicOpen, setFloorSwitcherOpen, setHotkeysOpen } = useHQ();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const typing = target instanceof HTMLElement &&
        (target.isContentEditable || target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement);
      if (typing || event.altKey || event.metaKey) return;
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'm') {
        event.preventDefault();
        setMusicOpen(!musicOpen);
      } else if (event.ctrlKey && event.key === '`') {
        event.preventDefault();
        setFloorSwitcherOpen(true);
      } else if (event.key === '?' || (event.shiftKey && event.key === '/')) {
        event.preventDefault();
        setHotkeysOpen(true);
      } else if (event.key === 'Escape') {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [musicOpen, setMusicOpen, setFloorSwitcherOpen, setHotkeysOpen]);

  if (!hydrated) {
    return <div className="h-dvh bg-background text-foreground" />;
  }

  const activePane = state.activeTab === 'desk'
    ? <DeskChatPane />
    : state.activeTab === 'study'
      ? <StudyPomodoroPane />
      : state.activeTab === 'it'
        ? <ITWorkspacePane key="it" initialSubTab="notes" />
        : state.activeTab === 'git'
          ? <ITWorkspacePane key="git" initialSubTab="git" />
          : <FigureStudioPane />;

  if (!hydrated) {
    return <div className="h-dvh bg-background text-foreground" />;
  }

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-background text-foreground">
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className="hidden min-h-0 shrink-0 lg:flex">
          <MetroSpaces />
          <div className="w-[340px] overflow-y-auto border-r border-border bg-canvas p-2.5 xl:w-[380px]">
            <OfficeScene />
          </div>
        </div>
        <div className={`fixed inset-0 z-40 lg:hidden ${drawerOpen ? 'flex' : 'hidden'}`}>
          <button type="button" aria-label="Close sidebar" className="absolute inset-0 bg-canvas/80 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
          <div className="relative z-10 flex h-full max-w-[92vw] flex-col overflow-y-auto border-r border-border bg-card shadow-xl sm:flex-row">
            <MetroSpaces onCloseMobile={() => setDrawerOpen(false)} />
            <div className="border-t border-border bg-canvas p-2.5 sm:w-[300px] sm:border-l sm:border-t-0">
              <OfficeScene />
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex min-h-12 items-center justify-between border-b border-border bg-card px-4">
            <span className="font-semibold text-ink">Pixel HQ</span>
            <button type="button" className="rounded-md border border-border px-3 py-1.5 text-sm lg:hidden" onClick={() => setDrawerOpen((open) => !open)}>Office menu</button>
          </header>
          <HQTabs />
          <div className="min-h-0 flex-1 overflow-y-auto">{activePane}</div>
        </div>
      </div>
      <StatusBar />
      <MusicboxModal />
      <HQOverlays />
    </div>
  );
}

export default function Page() {
  return (
    <HQProvider>
      <MusicProvider>
        <Workspace />
      </MusicProvider>
    </HQProvider>
  );
}
