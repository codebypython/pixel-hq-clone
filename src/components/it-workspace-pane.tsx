'use client';

import { useEffect, useMemo, useState } from 'react';
import { useHQ } from '@/components/hq-provider';
import {
  IT_CHEAT_SHEETS,
  codecTool,
  colorConvertTool,
  decodeJwtTool,
  formatJsonTool,
  parseInlineMarkdown,
  parseMarkdownBlocks,
  testRegexTool,
  timestampTool,
  type CodecMode,
} from '@/lib/it-tools';

type SubTab = 'notes' | 'cheats' | 'tools' | 'git';
type ToolId = 'json' | 'jwt' | 'regex' | 'codec' | 'timestamp' | 'color';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function InlineText({ text }: { text: string }) {
  return (
    <>
      {parseInlineMarkdown(text).map((token, index) => {
        if (token.type === 'link') {
          return <a className="text-accent underline" href={token.href} key={index} rel="noreferrer" target="_blank">{token.label}</a>;
        }
        if (token.type === 'bold') return <strong key={index}>{token.value}</strong>;
        if (token.type === 'italic') return <em key={index}>{token.value}</em>;
        if (token.type === 'code') return <code className="rounded bg-muted/15 px-1 text-xs" key={index}>{token.value}</code>;
        return <span key={index}>{token.value}</span>;
      })}
    </>
  );
}

function MarkdownPreview({ noteId, content, toggleChecklist }: { noteId: string; content: string; toggleChecklist: (id: string, line: number) => void }) {
  return (
    <div className="prose prose-sm max-w-none text-ink">
      {parseMarkdownBlocks(content).map((block, index) => {
        if (block.type === 'heading') {
          const Tag = block.level === 1 ? 'h1' : block.level === 2 ? 'h2' : 'h3';
          return <Tag className="mt-3 font-semibold first:mt-0" key={index}><InlineText text={block.text} /></Tag>;
        }
        if (block.type === 'code') return <pre className="overflow-x-auto rounded-lg bg-muted/10 p-3 text-xs" key={index}><code>{block.code}</code></pre>;
        if (block.type === 'checklist') return (
          <label className="flex gap-2 py-1" key={index}>
            <input checked={block.checked} onChange={() => toggleChecklist(noteId, block.lineIndex)} type="checkbox" />
            <span className={block.checked ? 'text-muted line-through' : ''}><InlineText text={block.text} /></span>
          </label>
        );
        if (block.type === 'list') return <ul className="list-disc pl-5" key={index}>{block.items.map((item) => <li key={item}><InlineText text={item} /></li>)}</ul>;
        if (block.type === 'quote') return <blockquote className="border-l-2 border-accent pl-3 text-muted" key={index}><InlineText text={block.text} /></blockquote>;
        return <p className="whitespace-pre-wrap" key={index}><InlineText text={block.text} /></p>;
      })}
    </div>
  );
}

export function ITWorkspacePane({ initialSubTab = 'notes' }: { initialSubTab?: SubTab } = {}) {
  const {
    state,
    upsertNote,
    deleteNote,
    toggleNoteChecklist,
    assignPetWorktreeFile,
    updateState,
    notify,
  } = useHQ();

  const [subTab, setSubTab] = useState<SubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);
  const [selectedNoteId, setSelectedNoteId] = useState(state.notes[0]?.id ?? '');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: '', folder: 'General', content: '' });
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [tool, setTool] = useState<ToolId>('json');
  const [toolInput, setToolInput] = useState('');
  const [toolExtra, setToolExtra] = useState('');
  const [toolOutput, setToolOutput] = useState<unknown>(null);
  const [fileInput, setFileInput] = useState<Record<string, { file: string; path: string }>>({});

  const selectedNote = state.notes.find((note) => note.id === selectedNoteId);
  const filteredSheets = useMemo(() => IT_CHEAT_SHEETS.filter((sheet) => {
    const matchesCategory = category === 'All' || sheet.category === category;
    const haystack = `${sheet.title} ${sheet.command} ${sheet.description}`.toLowerCase();
    return matchesCategory && haystack.includes(query.toLowerCase());
  }), [category, query]);

  function beginNewNote() {
    setSelectedNoteId('');
    setDraft({ title: '', folder: 'General', content: '' });
    setEditing(true);
  }

  function beginEditNote() {
    if (!selectedNote) return;
    setDraft({ title: selectedNote.title, folder: selectedNote.folder, content: selectedNote.content });
    setEditing(true);
  }

  function saveNote() {
    if (!draft.title.trim()) return;
    const id = selectedNote?.id ?? makeId('note');
    upsertNote({ id, title: draft.title.trim(), folder: draft.folder.trim() || 'General', content: draft.content, updatedAt: new Date().toISOString() });
    setSelectedNoteId(id);
    setEditing(false);
  }

  async function copyCommand(command: string) {
    await navigator.clipboard?.writeText(command);
    notify('Command copied.', 'success');
  }

  function runTool() {
    let result: unknown;
    if (tool === 'json') result = formatJsonTool(toolInput);
    if (tool === 'jwt') result = decodeJwtTool(toolInput);
    if (tool === 'regex') result = testRegexTool(toolInput, toolExtra || 'g', '');
    if (tool === 'codec') result = codecTool((toolExtra || 'base64-encode') as CodecMode, toolInput);
    if (tool === 'timestamp') result = timestampTool(toolInput);
    if (tool === 'color') result = colorConvertTool(toolInput);
    setToolOutput(result);
  }

  function updatePetWorktree(petId: string) {
    const value = fileInput[petId] ?? { file: '', path: '' };
    updateState((current) => ({
      ...current,
      pets: current.pets.map((pet) => pet.id === petId ? { ...pet, activeFile: value.file, worktreePath: value.path } : pet),
    }));
    if (value.file) assignPetWorktreeFile(petId, value.file);
  }

  return (
    <main className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-4 overflow-x-hidden px-3 py-4 sm:px-5">
      <nav className="flex min-w-0 gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1">
        {([
          ['notes', 'Notes Explorer'],
          ['cheats', 'Cheat Sheets'],
          ['tools', 'Offline tools'],
          ['git', 'Git & Clash'],
        ] as const).map(([id, label]) => (
          <button className={`shrink-0 rounded-lg px-3 py-2 text-sm ${subTab === id ? 'bg-accent text-accent-foreground' : 'text-muted hover:text-ink'}`} key={id} onClick={() => setSubTab(id)} type="button">{label}</button>
        ))}
      </nav>

      {subTab === 'notes' && (
        <section className="grid gap-4 lg:grid-cols-[240px_1fr]">
          <aside className="rounded-xl border border-border bg-surface p-3">
            <div className="flex items-center justify-between">
              <h1 className="font-semibold text-ink">Notes</h1>
              <button className="rounded-md bg-accent px-2 py-1 text-xs font-semibold text-accent-foreground" onClick={beginNewNote} type="button">New</button>
            </div>
            <div className="mt-3 grid gap-1">
              {state.notes.map((note) => (
                <button className={`rounded-md px-2 py-2 text-left text-sm ${selectedNoteId === note.id ? 'bg-accent/10 text-ink' : 'text-muted hover:text-ink'}`} key={note.id} onClick={() => { setSelectedNoteId(note.id); setEditing(false); }} type="button">
                  <div className="truncate font-medium">{note.title}</div>
                  <div className="text-xs">{note.folder}</div>
                </button>
              ))}
              {state.notes.length === 0 && <p className="py-6 text-center text-xs text-muted">No notes yet.</p>}
            </div>
          </aside>

          <article className="min-w-0 rounded-xl border border-border bg-surface p-4">
            {editing ? (
              <div className="grid gap-3">
                <input className="field" placeholder="Note title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                <input className="field" placeholder="Folder" value={draft.folder} onChange={(e) => setDraft({ ...draft, folder: e.target.value })} />
                <textarea className="field min-h-72 font-mono text-sm" placeholder="Markdown or code..." value={draft.content} onChange={(e) => setDraft({ ...draft, content: e.target.value })} />
                <div className="flex gap-2">
                  <button className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground" onClick={saveNote} type="button">Save note</button>
                  <button className="rounded-lg border border-border px-4 py-2 text-sm text-ink" onClick={() => setEditing(false)} type="button">Cancel</button>
                </div>
              </div>
            ) : selectedNote ? (
              <>
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                  <div><h2 className="text-xl font-semibold text-ink">{selectedNote.title}</h2><p className="text-xs text-muted">{selectedNote.folder}</p></div>
                  <div className="flex gap-2"><button className="text-sm text-muted hover:text-ink" onClick={beginEditNote} type="button">Edit</button><button className="text-sm text-muted hover:text-ink" onClick={() => { deleteNote(selectedNote.id); setSelectedNoteId(''); }} type="button">Delete</button></div>
                </div>
                <div className="mt-4"><MarkdownPreview content={selectedNote.content} noteId={selectedNote.id} toggleChecklist={toggleNoteChecklist} /></div>
              </>
            ) : <div className="py-16 text-center text-sm text-muted">Select a note or create one.</div>}
          </article>
        </section>
      )}

      {subTab === 'cheats' && (
        <section className="rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap gap-2">
            <input className="field min-w-48 flex-1" placeholder="Search commands..." value={query} onChange={(e) => setQuery(e.target.value)} />
            <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}><option>All</option><option>Git</option><option>Linux</option><option>SQL</option><option>DSA</option></select>
          </div>
          <div className="mt-4 grid min-w-0 gap-3 md:grid-cols-2">
            {filteredSheets.map((sheet) => <article className="min-w-0 rounded-lg border border-border p-3" key={sheet.id}><div className="flex justify-between gap-2"><div className="min-w-0"><span className="text-xs text-accent">{sheet.category}</span><h2 className="truncate font-semibold text-ink">{sheet.title}</h2></div><button className="shrink-0 text-xs text-muted hover:text-ink" onClick={() => void copyCommand(sheet.command)} type="button">Copy</button></div><p className="mt-2 text-sm text-muted">{sheet.description}</p><pre className="mt-3 max-w-full overflow-x-auto rounded-md bg-muted/10 p-2 text-xs text-ink"><code>{sheet.command}</code></pre></article>)}
          </div>
        </section>
      )}

      {subTab === 'tools' && (
        <section className="grid gap-4 lg:grid-cols-[180px_1fr]">
          <nav className="grid h-fit gap-1 rounded-xl border border-border bg-surface p-2">
            {([['json', 'JSON'], ['jwt', 'JWT'], ['regex', 'Regex'], ['codec', 'Base64 / URL'], ['timestamp', 'Timestamp'], ['color', 'Color']] as const).map(([id, label]) => <button className={`rounded-md px-3 py-2 text-left text-sm ${tool === id ? 'bg-accent/10 text-ink' : 'text-muted'}`} key={id} onClick={() => setTool(id)} type="button">{label}</button>)}
          </nav>
          <article className="min-w-0 rounded-xl border border-border bg-surface p-4">
            <textarea className="field min-h-40 w-full font-mono text-sm" placeholder="Input..." value={toolInput} onChange={(e) => setToolInput(e.target.value)} />
            {(tool === 'regex' || tool === 'codec') && <input className="field mt-2 w-full" placeholder={tool === 'regex' ? 'Flags, for example g' : 'Mode: base64-encode, base64-decode, url-encode, url-decode'} value={toolExtra} onChange={(e) => setToolExtra(e.target.value)} />}
            <button className="mt-3 rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground" onClick={runTool} type="button">Run tool</button>
            {toolOutput !== null && <pre className="mt-4 max-h-96 overflow-auto rounded-lg bg-muted/10 p-3 text-xs text-ink">{JSON.stringify(toolOutput, null, 2)}</pre>}
          </article>
        </section>
      )}

      {subTab === 'git' && (
        <section className="rounded-xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-xs font-semibold uppercase tracking-widest text-muted">Git worktree & clash simulator</p><h1 className="mt-1 text-xl font-semibold text-ink">Live office collisions</h1></div><p className="text-sm text-muted">Assign the same file across different worktrees to trigger a clash.</p></div>
          <div className="mt-4 grid gap-3">
            {state.pets.map((pet) => {
              const current = fileInput[pet.id] ?? { file: pet.activeFile, path: pet.worktreePath };
              const clash = state.pets.filter((other) => other.id !== pet.id && other.activeFile.trim() && other.activeFile.trim() === pet.activeFile.trim() && other.worktreePath.trim() && other.worktreePath.trim() !== pet.worktreePath.trim());
              return <div className="min-w-0 rounded-lg border border-border p-3" key={pet.id}><div className="flex flex-wrap items-center justify-between gap-2"><div className="min-w-0"><div className="truncate font-semibold text-ink">{pet.name}</div><div className="truncate text-xs text-muted">{pet.branch}</div></div>{clash.length > 0 && <span className="max-w-full truncate rounded-full bg-destructive/10 px-2 py-1 text-xs text-destructive">clash: {pet.activeFile}</span>}</div><div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2"><input className="field min-w-0 w-full" placeholder="Active file" value={current.file} onChange={(e) => setFileInput({ ...fileInput, [pet.id]: { ...current, file: e.target.value } })} /><input className="field min-w-0 w-full" placeholder="Worktree path" value={current.path} onChange={(e) => setFileInput({ ...fileInput, [pet.id]: { ...current, path: e.target.value } })} /></div><button className="mt-2 rounded-lg border border-border px-3 py-2 text-xs text-ink" onClick={() => updatePetWorktree(pet.id)} type="button">Assign worktree</button></div>;
            })}
            {state.pets.length === 0 && <div className="py-10 text-center text-sm text-muted">No pets available.</div>}
          </div>
        </section>
      )}
    </main>
  );
}

export function GitClashPane() {
  return <ITWorkspacePane initialSubTab="git" />;
}
