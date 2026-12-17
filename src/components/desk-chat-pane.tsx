'use client';

import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useHQ } from '@/components/hq-provider';
import { PixelSpriteSvg } from '@/components/pixel-sprite-svg';
import { parseInlineMarkdown, parseMarkdownBlocks } from '@/lib/it-tools';
import type { AgentPet, PetStatus, RouterProviderInfo } from '@/lib/types';

type ChatMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
};

const STANDARD_MODELS = [
  'huynhhao/gpt-6.3-astra',
  'xpiki-claude/claude-opus-5',
  'xpiki-claude/claude-sonnet-5',
  'xpiki-gpt/gpt-6-astra',
  'api-gemini/gemini-3-flash-preview',
  'freemodel/gpt-6.2-astra',
];

function InlineText({ text }: { text: string }) {
  return (
    <>
      {parseInlineMarkdown(text).map((token, index) => {
        if (token.type === 'link') {
          return <a key={index} href={token.href} target="_blank" rel="noreferrer" className="text-accent underline">{token.label}</a>;
        }
        if (token.type === 'bold') return <strong key={index}>{token.value}</strong>;
        if (token.type === 'italic') return <em key={index}>{token.value}</em>;
        if (token.type === 'code') return <code key={index} className="rounded bg-elevated px-1 py-0.5">{token.value}</code>;
        return <span key={index}>{token.value}</span>;
      })}
    </>
  );
}

function Markdown({ content }: { content: string }) {
  const blocks = parseMarkdownBlocks(content);
  return (
    <div className="space-y-2 break-words">
      {blocks.map((block, index): ReactNode => {
        if (block.type === 'heading') {
          const Tag = `h${block.level}` as 'h1' | 'h2' | 'h3';
          return <Tag key={index} className="font-semibold text-ink"><InlineText text={block.text} /></Tag>;
        }
        if (block.type === 'paragraph') return <p key={index} className="whitespace-pre-wrap"><InlineText text={block.text} /></p>;
        if (block.type === 'code') return <pre key={index} className="overflow-x-auto rounded-md bg-elevated p-3 text-xs"><code>{block.code}</code></pre>;
        if (block.type === 'list') return <ul key={index} className="list-inside list-disc">{block.items.map((item, itemIndex) => <li key={itemIndex}><InlineText text={item} /></li>)}</ul>;
        if (block.type === 'checklist') return <p key={index}><span aria-label={block.checked ? 'Completed' : 'Not completed'}>{block.checked ? '[x]' : '[ ]'}</span> <InlineText text={block.text} /></p>;
        return <blockquote key={index} className="border-l-2 border-border pl-3 text-muted"><InlineText text={block.text} /></blockquote>;
      })}
    </div>
  );
}

function petStatusLabel(status: PetStatus): string {
  return status === 'needs-you' ? 'Needs You' : status === 'shipped' ? 'Shipped' : status[0]!.toUpperCase() + status.slice(1);
}

export function DeskChatPane() {
  const {
    state,
    routerStatus,
    setPetStatus,
    compactPetById,
    setStudioPetId,
    notify,
  } = useHQ();
  const pet = state.pets.find((item) => item.id === state.selectedPetId) ?? null;
  const initialModel = pet?.model && STANDARD_MODELS.includes(pet.model) ? pet.model : STANDARD_MODELS[0]!;
  const [model, setModel] = useState(initialModel);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);

  const models = useMemo(() => {
    const available = routerStatus?.providers.flatMap((provider: RouterProviderInfo) =>
      provider.model ? [provider.model] : [],
    ) ?? [];
    return Array.from(new Set([...available, ...STANDARD_MODELS]));
  }, [routerStatus]);

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const prompt = input.trim();
    if (!prompt || !pet || streaming) return;

    const userMessage: ChatMessage = { id: crypto.randomUUID(), role: 'user', content: prompt };
    const assistantMessage: ChatMessage = { id: crypto.randomUUID(), role: 'assistant', content: '' };
    setMessages((current) => [...current, userMessage, assistantMessage]);
    setInput('');
    setStreaming(true);
    setPetStatus(pet.id, 'working');

    try {
      const response = await fetch('/api/agent-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify({
          model,
          prompt,
          agentName: pet.name,
          systemPrompt: `You are ${pet.name} (${pet.roleTitle}), a coding assistant in Pixel HQ. Reply concisely and helpfully in Vietnamese or English matching the user.`,
        }),
      });
      if (!response.ok || !response.body) throw new Error(`Chat request failed (${response.status}).`);

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let completedText = '';

      const consume = (chunk: string) => {
        buffer += chunk;
        const events = buffer.split(/\r?\n\r?\n/);
        buffer = events.pop() ?? '';
        for (const eventText of events) {
          for (const line of eventText.split(/\r?\n/)) {
            if (!line.startsWith('data:')) continue;
            const payload = line.slice(5).trim();
            if (!payload || payload === '[DONE]') continue;
            try {
              const data: unknown = JSON.parse(payload);
              if (typeof data === 'object' && data !== null && 'delta' in data && typeof data.delta === 'string') {
                completedText += data.delta;
                setMessages((current) => current.map((message) =>
                  message.id === assistantMessage.id ? { ...message, content: completedText } : message,
                ));
              }
              if (typeof data === 'object' && data !== null && 'error' in data && typeof data.error === 'string') {
                throw new Error(data.error);
              }
            } catch (error) {
              if (error instanceof SyntaxError) continue;
              throw error;
            }
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        consume(decoder.decode(value, { stream: true }));
      }
      consume(decoder.decode());
      if (buffer.startsWith('data:')) consume(`${buffer}\n\n`);
      setPetStatus(pet.id, 'shipped');
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : 'Unable to complete chat request.';
      setMessages((current) => current.map((message) =>
        message.id === assistantMessage.id && !message.content
          ? { ...message, content: `[Error] ${errMsg}` }
          : message,
      ));
      setPetStatus(pet.id, 'needs-you');
      notify(errMsg, 'error');
    } finally {
      setStreaming(false);
    }
  };

  if (!pet) {
    return (
      <aside className="flex h-full min-h-64 flex-col items-center justify-center rounded-xl border border-border bg-surface p-6 text-center">
        <h2 className="font-semibold text-ink">Agent Desk</h2>
        <p className="mt-2 text-sm text-muted">Chọn một agent để xem thông tin và bắt đầu trò chuyện.</p>
      </aside>
    );
  }

  const figure = pet.customFigureId
    ? state.customFigures.find((item) => item.id === pet.customFigureId) ?? null
    : null;

  return (
    <aside className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border bg-surface text-ink">
      <section className="border-b border-border p-4">
        <div className="flex items-center gap-4">
          <PixelSpriteSvg
            species={pet.species}
            status={pet.status}
            customFigure={figure}
            subAgents={pet.subAgents}
            helperBots={pet.helperBots}
            className="h-16 w-16 shrink-0"
            label={`${pet.name}, ${petStatusLabel(pet.status)}`}
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-semibold">{pet.name}</h2>
              <span className="rounded-full border border-border px-2 py-0.5 text-xs capitalize">{pet.species}</span>
            </div>
            <p className="text-sm text-muted">{pet.roleTitle}</p>
            <p className="mt-1 truncate text-xs text-muted" title={pet.worktreePath}>{pet.worktreePath || 'No worktree assigned'}</p>
            <p className="truncate text-xs text-muted">Branch: {pet.branch || '—'}</p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          {(['hp', 'sp'] as const).map((key) => {
            const value = Math.max(0, Math.min(100, pet[key]));
            return (
              <div key={key}>
                <div className="mb-1 flex justify-between text-xs"><span>{key.toUpperCase()}</span><span>{value}%</span></div>
                <progress className="h-2 w-full accent-accent" max={100} value={value} aria-label={`${key.toUpperCase()} ${value}%`} />
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {(['working', 'needs-you', 'shipped', 'idle'] as PetStatus[]).map((status) => (
            <button
              key={status}
              type="button"
              className="rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-elevated"
              aria-pressed={pet.status === status}
              onClick={() => setPetStatus(pet.id, status)}
            >
              {petStatusLabel(status)}
            </button>
          ))}
          <button type="button" className="rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-elevated" onClick={() => compactPetById(pet.id)}>/compact</button>
          <button type="button" className="rounded-md border border-border px-2.5 py-1.5 text-xs hover:bg-elevated" onClick={() => setStudioPetId(pet.id)}>Mở Pixel Studio</button>
        </div>
      </section>

      <section className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-2 border-b border-border p-3">
          <label className="shrink-0 text-xs text-muted" htmlFor="desk-model">Model</label>
          <select
            id="desk-model"
            className="min-w-0 flex-1 rounded-md border border-border bg-surface px-2 py-1.5 text-sm"
            value={model}
            onChange={(event) => setModel(event.target.value)}
          >
            {models.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
          {!messages.length && <p className="text-sm text-muted">Trò chuyện với {pet.name} về công việc trong workspace.</p>}
          {messages.map((message) => (
            <article key={message.id} className={`rounded-lg p-3 text-sm ${message.role === 'user' ? 'ml-6 bg-elevated' : 'mr-3 border border-border'}`}>
              <p className="mb-1 text-xs font-medium text-muted">{message.role === 'user' ? 'You' : pet.name}</p>
              {message.role === 'assistant' ? (
                message.content ? <Markdown content={message.content} /> : streaming ? <p className="text-muted">Đang trả lời…</p> : null
              ) : <p className="whitespace-pre-wrap">{message.content}</p>}
            </article>
          ))}
        </div>

        <form className="border-t border-border p-3" onSubmit={sendMessage}>
          <label className="sr-only" htmlFor="desk-chat-input">Message agent</label>
          <div className="flex items-end gap-2">
            <textarea
              id="desk-chat-input"
              className="min-h-11 min-w-0 flex-1 resize-y rounded-md border border-border bg-surface px-3 py-2 text-sm"
              placeholder="Message your agent…"
              value={input}
              rows={2}
              onChange={(event) => setInput(event.target.value)}
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="rounded-md bg-accent px-4 py-2 text-sm font-medium text-on-accent disabled:cursor-not-allowed disabled:opacity-50"
            >
              {streaming ? 'Sending…' : 'Send'}
            </button>
          </div>
        </form>
      </section>
    </aside>
  );
}

export default DeskChatPane;
