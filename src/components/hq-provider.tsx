'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  loadState,
  parseAndValidateBackup,
  saveState,
} from '@/lib/storage';
import { SPECIES_META } from '@/lib/pixel-sprites';
import {
  compactPet,
  movePetToCell,
  settleAllShipped,
} from '@/lib/office-engine';
import { setPomodoroPreset, tickPomodoro } from '@/lib/study-engine';
import { buildYouTubeTrack } from '@/lib/youtube';
import { createDefaultState } from '@/lib/sample-data';
import type {
  AgentPet,
  CustomFigure,
  ExamItem,
  MarkdownNote,
  PetSpecies,
  PetStatus,
  PixelColorKey,
  PixelGrid,
  PixelHQState,
  PomodoroState,
  RouterStatusResponse,
  StudyTask,
  TabId,
  ThemeId,
  YouTubeTrack,
} from '@/lib/types';

export type HQToastType = 'success' | 'error' | 'info';

export interface HQToast {
  message: string;
  type: HQToastType;
}

interface HQContextValue {
  state: PixelHQState;
  hydrated: boolean;
  routerStatus: RouterStatusResponse | null;
  refreshRouterStatus: () => Promise<void>;
  nowMs: number;
  toast: HQToast | null;
  setTheme: (theme: ThemeId) => void;
  setActiveTab: (tab: TabId) => void;
  setActiveSpace: (spaceId: string) => void;
  toggleAllSpaces: () => void;
  focusPet: (petId: string | null) => void;
  renamePet: (petId: string, name: string) => void;
  setPetStatus: (petId: string, status: PetStatus) => void;
  movePet: (petId: string, row: number, col: number) => void;
  compactPetById: (petId: string) => void;
  settleShippedPets: () => void;
  hireAgent: (species: PetSpecies, name?: string) => void;
  assignPetWorktreeFile: (petId: string, file: string) => void;
  saveCustomFigure: (figure: CustomFigure, petId?: string) => void;
  addTask: (task: StudyTask) => void;
  moveTask: (taskId: string, status: StudyTask['status']) => void;
  deleteTask: (taskId: string) => void;
  addExam: (exam: ExamItem) => void;
  deleteExam: (examId: string) => void;
  upsertNote: (note: MarkdownNote) => void;
  deleteNote: (noteId: string) => void;
  toggleNoteChecklist: (noteId: string, lineIndex: number) => void;
  togglePomodoro: () => void;
  resetPomodoro: () => void;
  setPomodoroDuration: (focusMinutes: number, breakMinutes: number) => void;
  toggleSyncMusic: () => void;
  addYouTubeTrack: (track: YouTubeTrack) => void;
  removeYouTubeTrack: (trackId: string) => void;
  importBackupJson: (raw: string) => boolean;
  resetToDefault: () => void;
  musicOpen: boolean;
  setMusicOpen: (open: boolean) => void;
  studioPetId: string | null;
  setStudioPetId: (petId: string | null) => void;
  floorSwitcherOpen: boolean;
  setFloorSwitcherOpen: (open: boolean) => void;
  hotkeysOpen: boolean;
  setHotkeysOpen: (open: boolean) => void;
  hireOpen: boolean;
  setHireOpen: (open: boolean) => void;
  updateState: (updater: (current: PixelHQState) => PixelHQState) => void;
  notify: (message: string, type?: HQToastType) => void;
}

const HQContext = createContext<HQContextValue | null>(null);

export function HQProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PixelHQState>(() => createDefaultState());
  const [hydrated, setHydrated] = useState(false);
  const [routerStatus, setRouterStatus] = useState<RouterStatusResponse | null>(null);
  const [nowMs, setNowMs] = useState(0);
  const [toast, setToast] = useState<HQToast | null>(null);
  const [musicOpen, setMusicOpen] = useState(false);
  const [studioPetId, setStudioPetId] = useState<string | null>(null);
  const [floorSwitcherOpen, setFloorSwitcherOpen] = useState(false);
  const [hotkeysOpen, setHotkeysOpen] = useState(false);
  const [hireOpen, setHireOpen] = useState(false);

  useEffect(() => {
    setState(loadState());
    setNowMs(Date.now());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveState(state);
    document.documentElement.setAttribute('data-theme', state.theme);
  }, [hydrated, state]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 10_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!hydrated || !state.pomodoro.running) return;
    const timer = window.setInterval(() => {
      setState((current) => {
        const result = tickPomodoro(current.pomodoro);
        return result.next === current.pomodoro
          ? current
          : { ...current, pomodoro: result.next };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [hydrated, state.pomodoro.running]);

  const refreshRouterStatus = useCallback(async () => {
    try {
      const response = await fetch('/api/router-status', { cache: 'no-store' });
      if (!response.ok) throw new Error('Router status request failed.');
      const result: unknown = await response.json();
      setRouterStatus(result as RouterStatusResponse);
    } catch {
      setRouterStatus(null);
    }
  }, []);

  useEffect(() => {
    void refreshRouterStatus();
  }, [refreshRouterStatus]);

  const notify = useCallback((message: string, type: HQToastType = 'info') => {
    setToast({ message, type });
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  const updateState = useCallback(
    (updater: (current: PixelHQState) => PixelHQState) =>
      setState((current) => updater(current)),
    [],
  );

  const value = useMemo<HQContextValue>(() => {
    const setTheme = (theme: ThemeId) =>
      updateState((current) => ({ ...current, theme }));
    const setActiveTab = (activeTab: TabId) =>
      updateState((current) => ({ ...current, activeTab }));
    const setActiveSpace = (activeSpaceId: string) =>
      updateState((current) => ({
        ...current,
        activeSpaceId,
        pomodoro: { ...current.pomodoro, linkedSpaceId: activeSpaceId },
      }));
    const toggleAllSpaces = () =>
      updateState((current) => ({
        ...current,
        showAllSpaces: !(current.showAllSpaces ?? false),
      }));
    const focusPet = (selectedPetId: string | null) =>
      updateState((current) => ({ ...current, selectedPetId }));
    const renamePet = (petId: string, name: string) =>
      updateState((current) => ({
        ...current,
        pets: current.pets.map((pet) => pet.id === petId ? { ...pet, name } : pet),
      }));
    const setPetStatus = (petId: string, status: PetStatus) =>
      updateState((current) => ({
        ...current,
        pets: current.pets.map((pet) =>
          pet.id === petId ? { ...pet, status, lastActiveAt: Date.now() } : pet,
        ),
      }));
    const movePet = (petId: string, row: number, col: number) =>
      updateState((current) => ({
        ...current,
        pets: movePetToCell(current.pets, petId, row, col),
      }));
    const compactPetById = (petId: string) =>
      updateState((current) => ({
        ...current,
        pets: compactPet(current.pets, petId, Date.now()).pets,
      }));
    const settleShippedPets = () =>
      updateState((current) => ({
        ...current,
        pets: settleAllShipped(current.pets, Date.now()).pets,
      }));
    const hireAgent = (species: PetSpecies, name?: string) =>
      updateState((current) => {
        const occupied = new Set(
          current.pets
            .filter((pet) => pet.spaceId === current.activeSpaceId)
            .map((pet) => `${pet.row}:${pet.col}`),
        );
        let cell: { row: number; col: number } | null = null;
        for (let row = 0; row < 3 && !cell; row += 1) {
          for (let col = 0; col < 4; col += 1) {
            if (!occupied.has(`${row}:${col}`)) {
              cell = { row, col };
              break;
            }
          }
        }
        if (!cell) return current;
        const meta = SPECIES_META[species];
        const pet: AgentPet = {
          id: `pet-${crypto.randomUUID()}`,
          name: name?.trim() || meta.label,
          roleTitle: meta.defaultRole,
          species,
          spaceId: current.activeSpaceId,
          row: cell.row,
          col: cell.col,
          status: 'idle',
          hp: 100,
          sp: 100,
          model: meta.defaultModel,
          branch: 'main',
          activeFile: '',
          worktreePath: '',
          subAgents: 0,
          helperBots: 0,
          shippedCount: 0,
          lastActiveAt: Date.now(),
        };
        return { ...current, pets: [...current.pets, pet], selectedPetId: pet.id };
      });
    const assignPetWorktreeFile = (petId: string, file: string) =>
      updateState((current) => ({
        ...current,
        pets: current.pets.map((pet) => pet.id === petId ? { ...pet, activeFile: file } : pet),
      }));
    const saveCustomFigure = (figure: CustomFigure, petId?: string) =>
      updateState((current) => ({
        ...current,
        customFigures: [
          ...current.customFigures.filter((item) => item.id !== figure.id),
          figure,
        ],
        pets: petId
          ? current.pets.map((pet) =>
              pet.id === petId ? { ...pet, customFigureId: figure.id } : pet,
            )
          : current.pets,
      }));
    const addTask = (task: StudyTask) =>
      updateState((current) => ({
        ...current,
        tasks: [
          ...current.tasks,
          {
            ...task,
            title: task.title.trim() || 'Untitled task',
            course: task.course.trim() || 'Chung',
            dueDate: /^\d{4}-\d{2}-\d{2}$/.test(task.dueDate)
              ? task.dueDate
              : new Date().toISOString().slice(0, 10),
          },
        ],
      }));
    const moveTask = (taskId: string, status: StudyTask['status']) =>
      updateState((current) => ({
        ...current,
        tasks: current.tasks.map((task) => task.id === taskId ? { ...task, status } : task),
      }));
    const deleteTask = (taskId: string) =>
      updateState((current) => ({
        ...current,
        tasks: current.tasks.filter((task) => task.id !== taskId),
      }));
    const addExam = (exam: ExamItem) =>
      updateState((current) => ({
        ...current,
        exams: [
          ...current.exams,
          {
            ...exam,
            course: exam.course.trim() || 'Chung',
            examDate: /^\d{4}-\d{2}-\d{2}$/.test(exam.examDate)
              ? exam.examDate
              : new Date().toISOString().slice(0, 10),
          },
        ],
      }));
    const deleteExam = (examId: string) =>
      updateState((current) => ({
        ...current,
        exams: current.exams.filter((exam) => exam.id !== examId),
      }));
    const upsertNote = (note: MarkdownNote) =>
      updateState((current) => ({
        ...current,
        notes: [
          ...current.notes.filter((item) => item.id !== note.id),
          { ...note, updatedAt: new Date().toISOString() },
        ],
      }));
    const deleteNote = (noteId: string) =>
      updateState((current) => ({
        ...current,
        notes: current.notes.filter((note) => note.id !== noteId),
      }));
    const toggleNoteChecklist = (noteId: string, lineIndex: number) =>
      updateState((current) => ({
        ...current,
        notes: current.notes.map((note) => {
          if (note.id !== noteId) return note;
          const lines = note.content.split('\n');
          const line = lines[lineIndex];
          if (line === undefined || !/^\s*-\s\[[ xX]\]/.test(line)) return note;
          lines[lineIndex] = line.replace(/\[([ xX])\]/, (_match, mark: string) =>
            mark === ' ' ? '[x]' : '[ ]',
          );
          return { ...note, content: lines.join('\n'), updatedAt: new Date().toISOString() };
        }),
      }));
    const togglePomodoro = () =>
      updateState((current) => ({
        ...current,
        pomodoro: { ...current.pomodoro, running: !current.pomodoro.running },
      }));
    const resetPomodoro = () =>
      updateState((current) => ({
        ...current,
        pomodoro: {
          ...current.pomodoro,
          mode: 'focus',
          running: false,
          remainingSeconds: current.pomodoro.focusMinutes * 60,
        },
      }));
    const setPomodoroDuration = (focusMinutes: number, breakMinutes: number) =>
      updateState((current) => ({
        ...current,
        pomodoro: setPomodoroPreset(current.pomodoro, focusMinutes, breakMinutes),
      }));
    const toggleSyncMusic = () =>
      updateState((current) => ({
        ...current,
        pomodoro: { ...current.pomodoro, syncMusic: !current.pomodoro.syncMusic },
      }));
    const addYouTubeTrack = (track: YouTubeTrack) =>
      updateState((current) => ({
        ...current,
        youtubeTracks: [...current.youtubeTracks, track],
      }));
    const removeYouTubeTrack = (trackId: string) =>
      updateState((current) => ({
        ...current,
        youtubeTracks: current.youtubeTracks.filter((track) => track.id !== trackId),
      }));
    const importBackupJson = (raw: string) => {
      const result = parseAndValidateBackup(raw);
      if (!result.ok) {
        notify(result.error, 'error');
        return false;
      }
      setState(result.state);
      notify('Backup imported.', 'success');
      return true;
    };
    const resetToDefault = () => {
      setState(createDefaultState());
      notify('Workspace reset.', 'success');
    };

    return {
      state, hydrated, routerStatus, refreshRouterStatus, nowMs, toast,
      setTheme, setActiveTab, setActiveSpace, toggleAllSpaces, focusPet,
      renamePet, setPetStatus, movePet, compactPetById, settleShippedPets,
      hireAgent, assignPetWorktreeFile, saveCustomFigure, addTask, moveTask,
      deleteTask, addExam, deleteExam, upsertNote, deleteNote,
      toggleNoteChecklist, togglePomodoro, resetPomodoro, setPomodoroDuration,
      toggleSyncMusic, addYouTubeTrack, removeYouTubeTrack, importBackupJson,
      resetToDefault, musicOpen, setMusicOpen, studioPetId, setStudioPetId,
      floorSwitcherOpen, setFloorSwitcherOpen, hotkeysOpen, setHotkeysOpen,
      hireOpen, setHireOpen, updateState, notify,
    };
  }, [
    state, hydrated, routerStatus, refreshRouterStatus, nowMs, toast, updateState,
    notify, musicOpen, studioPetId, floorSwitcherOpen, hotkeysOpen, hireOpen,
  ]);

  return <HQContext.Provider value={value}>{children}</HQContext.Provider>;
}

export function useHQ(): HQContextValue {
  const context = useContext(HQContext);
  if (!context) throw new Error('useHQ must be used within an HQProvider.');
  return context;
}
