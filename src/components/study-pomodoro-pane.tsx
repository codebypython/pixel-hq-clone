'use client';

import { useEffect, useMemo, useState } from 'react';
import { useHQ } from '@/components/hq-provider';
import {
  computeLevelFromXp,
  getExamCountdown,
} from '@/lib/study-engine';
import type { StudyTask } from '@/lib/types';

const columns: Array<{ id: StudyTask['status']; label: string }> = [
  { id: 'todo', label: 'Todo' },
  { id: 'doing', label: 'Doing' },
  { id: 'review', label: 'Review' },
  { id: 'done', label: 'Done' },
];

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  return `${String(Math.floor(safe / 60)).padStart(2, '0')}:${String(
    safe % 60,
  ).padStart(2, '0')}`;
}

export function StudyPomodoroPane() {
  const {
    state,
    nowMs,
    togglePomodoro,
    resetPomodoro,
    setPomodoroDuration,
    addTask,
    moveTask,
    deleteTask,
    addExam,
    deleteExam,
    notify,
  } = useHQ();

  const [customFocus, setCustomFocus] = useState(String(state.pomodoro.focusMinutes));
  const [customBreak, setCustomBreak] = useState(String(state.pomodoro.breakMinutes));
  const [taskForm, setTaskForm] = useState({
    title: '',
    course: '',
    priority: 'medium' as StudyTask['priority'],
    dueDate: '',
  });
  const [examForm, setExamForm] = useState({
    course: '',
    examDate: '',
    room: '',
    note: '',
  });
  const [celebrate, setCelebrate] = useState(false);

  const level = computeLevelFromXp(state.pomodoro.xp);
  const linkedSpace = state.spaces.find(
    (space) => space.id === state.pomodoro.linkedSpaceId,
  );

  useEffect(() => {
    if (!celebrate) return;
    const timer = window.setTimeout(() => setCelebrate(false), 2400);
    return () => window.clearTimeout(timer);
  }, [celebrate]);

  const sortedTasks = useMemo(
    () => [...state.tasks].sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    [state.tasks],
  );

  function submitTask(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!taskForm.title.trim()) return;
    addTask({
      id: makeId('task'),
      title: taskForm.title.trim(),
      course: taskForm.course.trim(),
      priority: taskForm.priority,
      dueDate: taskForm.dueDate,
      status: 'todo',
      pomodorosDone: 0,
    });
    setTaskForm({ title: '', course: '', priority: 'medium', dueDate: '' });
  }

  function submitExam(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!examForm.course.trim() || !examForm.examDate) return;
    addExam({
      id: makeId('exam'),
      course: examForm.course.trim(),
      examDate: examForm.examDate,
      room: examForm.room.trim(),
      note: examForm.note.trim(),
    });
    setExamForm({ course: '', examDate: '', room: '', note: '' });
  }

  function applyCustomPreset() {
    const focus = Number(customFocus);
    const breakMinutes = Number(customBreak);
    if (Number.isInteger(focus) && Number.isInteger(breakMinutes) && focus > 0 && breakMinutes > 0) {
      setPomodoroDuration(focus, breakMinutes);
    }
  }

  function changeTaskStatus(task: StudyTask, direction: -1 | 1) {
    const index = columns.findIndex((column) => column.id === task.status);
    const next = columns[index + direction];
    if (next) moveTask(task.id, next.id);
  }

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-3 py-4 sm:px-5">
      <section className="grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
        <article className="rounded-xl border border-border bg-surface p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-muted">
                Pomodoro focus timer
              </p>
              <h1 className="mt-1 text-xl font-semibold text-ink">
                {state.pomodoro.mode === 'focus' ? 'Deep work' : 'Recovery'}
              </h1>
            </div>
            <div className="rounded-lg border border-border px-3 py-2 text-right text-xs">
              <div className="font-semibold text-ink">Level {level.level}</div>
              <div className="text-muted">{level.currentXp}/{level.nextLevelXp} XP</div>
              <div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-muted/20">
                <div
                  className="h-full rounded-full bg-accent transition-all"
                  style={{ width: `${(level.currentXp / level.nextLevelXp) * 100}%` }}
                />
              </div>
            </div>
          </div>

          <div className="py-8 text-center">
            <div className="font-mono text-6xl font-bold tabular-nums tracking-tight text-ink sm:text-8xl">
              {formatTime(state.pomodoro.remainingSeconds)}
            </div>
            <p className="mt-2 text-sm text-muted">
              {state.pomodoro.completedSessions} completed sessions
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-2">
            <button
              className="rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground"
              onClick={togglePomodoro}
              type="button"
            >
              {state.pomodoro.running ? 'Pause' : 'Start'}
            </button>
            <button className="rounded-lg border border-border px-5 py-2.5 text-sm text-ink" onClick={resetPomodoro} type="button">
              Reset
            </button>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {[25, 50].map((minutes) => (
              <button
                className="rounded-md border border-border px-3 py-1.5 text-xs text-ink hover:bg-muted/10"
                key={minutes}
                onClick={() => setPomodoroDuration(minutes, minutes === 25 ? 5 : 10)}
                type="button"
              >
                {minutes}/{minutes === 25 ? 5 : 10}
              </button>
            ))}
            <input
              aria-label="Custom focus minutes"
              className="w-16 rounded-md border border-border bg-transparent px-2 py-1.5 text-center text-xs text-ink"
              min="1"
              onChange={(event) => setCustomFocus(event.target.value)}
              type="number"
              value={customFocus}
            />
            <span className="text-xs text-muted">/</span>
            <input
              aria-label="Custom break minutes"
              className="w-16 rounded-md border border-border bg-transparent px-2 py-1.5 text-center text-xs text-ink"
              min="1"
              onChange={(event) => setCustomBreak(event.target.value)}
              type="number"
              value={customBreak}
            />
            <button className="rounded-md border border-border px-3 py-1.5 text-xs text-ink" onClick={applyCustomPreset} type="button">
              Custom
            </button>
          </div>

          <div className="mt-5 rounded-lg border border-border bg-muted/5 p-3 text-sm">
            <span className="font-medium text-ink">Linked space</span>
            <span className="ml-2 text-muted">{linkedSpace?.name ?? 'No space selected'}</span>
            {state.pomodoro.running && linkedSpace && (
              <p className="mt-1 text-xs text-accent">
                Pets in this space are working at their desks.
              </p>
            )}
          </div>

          {celebrate && (
            <div className="mt-3 rounded-lg border border-accent bg-accent/10 px-3 py-2 text-center text-sm font-medium text-ink">
              Focus complete. XP awarded and the office plant grew.
            </div>
          )}
        </article>

        <article className="rounded-xl border border-border bg-surface p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-muted">Exam countdown</p>
              <h2 className="mt-1 text-lg font-semibold text-ink">Upcoming exams</h2>
            </div>
            <span className="text-xs text-muted">{state.exams.length} scheduled</span>
          </div>

          <form className="mt-4 grid gap-2 sm:grid-cols-2" onSubmit={submitExam}>
            <input className="field" placeholder="Course" value={examForm.course} onChange={(e) => setExamForm({ ...examForm, course: e.target.value })} />
            <input className="field" type="datetime-local" value={examForm.examDate} onChange={(e) => setExamForm({ ...examForm, examDate: e.target.value })} />
            <input className="field" placeholder="Room" value={examForm.room} onChange={(e) => setExamForm({ ...examForm, room: e.target.value })} />
            <input className="field" placeholder="Note" value={examForm.note} onChange={(e) => setExamForm({ ...examForm, note: e.target.value })} />
            <button className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground sm:col-span-2" type="submit">
              Add exam
            </button>
          </form>

          <div className="mt-4 grid gap-2">
            {state.exams.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted">
                No exams yet. Add a date to keep it visible.
              </div>
            ) : state.exams.map((exam) => {
              const countdown = getExamCountdown(exam.examDate, nowMs || Date.now());
              return (
                <div className="rounded-lg border border-border p-3" key={exam.id}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-semibold text-ink">{exam.course}</div>
                      <div className="text-sm text-muted">{countdown.label}{exam.room ? ` · ${exam.room}` : ''}</div>
                      {exam.note && <div className="mt-1 text-xs text-muted">{exam.note}</div>}
                    </div>
                    <button className="text-xs text-muted hover:text-ink" onClick={() => deleteExam(exam.id)} type="button">Delete</button>
                  </div>
                </div>
              );
            })}
          </div>
        </article>
      </section>

      <section className="rounded-xl border border-border bg-surface p-4 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-muted">Kanban deadlines</p>
            <h2 className="mt-1 text-lg font-semibold text-ink">Study tasks</h2>
          </div>
          <form className="grid w-full gap-2 sm:grid-cols-2 lg:grid-cols-5" onSubmit={submitTask}>
            <input className="field lg:col-span-2" placeholder="Task title" value={taskForm.title} onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })} />
            <input className="field" placeholder="Course" value={taskForm.course} onChange={(e) => setTaskForm({ ...taskForm, course: e.target.value })} />
            <select className="field" value={taskForm.priority} onChange={(e) => setTaskForm({ ...taskForm, priority: e.target.value as StudyTask['priority'] })}>
              <option value="low">Low priority</option>
              <option value="medium">Medium priority</option>
              <option value="high">High priority</option>
            </select>
            <input className="field" type="date" value={taskForm.dueDate} onChange={(e) => setTaskForm({ ...taskForm, dueDate: e.target.value })} />
            <button className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-foreground lg:col-span-5" type="submit">Add task</button>
          </form>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {columns.map((column) => {
            const tasks = sortedTasks.filter((task) => task.status === column.id);
            return (
              <div className="min-h-36 rounded-lg border border-border bg-muted/5 p-3" key={column.id}>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-ink">{column.label}</h3>
                  <span className="text-xs text-muted">{tasks.length}</span>
                </div>
                <div className="mt-3 grid gap-2">
                  {tasks.length === 0 ? (
                    <div className="rounded-md border border-dashed border-border px-2 py-4 text-center text-xs text-muted">Nothing here yet</div>
                  ) : tasks.map((task) => (
                    <div className="rounded-md border border-border bg-surface p-2.5" key={task.id}>
                      <div className="font-medium text-ink">{task.title}</div>
                      <div className="mt-1 text-xs text-muted">{task.course || 'No course'}{task.dueDate ? ` · ${task.dueDate}` : ''}</div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <button className="rounded border border-border px-1.5 py-1 text-xs text-muted disabled:opacity-40" disabled={column.id === 'todo'} onClick={() => changeTaskStatus(task, -1)} type="button">←</button>
                        <select className="min-w-0 flex-1 rounded border border-border bg-transparent px-1 py-1 text-xs text-ink" value={task.status} onChange={(e) => moveTask(task.id, e.target.value as StudyTask['status'])}>
                          {columns.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
                        </select>
                        <button className="rounded border border-border px-1.5 py-1 text-xs text-muted disabled:opacity-40" disabled={column.id === 'done'} onClick={() => changeTaskStatus(task, 1)} type="button">→</button>
                        <button className="rounded border border-border px-1.5 py-1 text-xs text-muted" onClick={() => deleteTask(task.id)} type="button">Delete</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
