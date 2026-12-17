import { join } from 'node:path';
import type { RouterProviderInfo, RouterStatusResponse } from './types';

export const ROUTER_ORIGIN = 'http://127.0.0.1:20128';

export const ALLOWED_MODEL_PREFIXES = [
  'huynhhao/',
  'xpiki-claude/',
  'xpiki-gpt/',
  'api-gemini/',
  'api-groq/',
  'freemodel/',
] as const;

const SECRET_FIELD = /key|token|secret|auth|pass|credential/i;
const SECRET_VALUE = /sk-[A-Za-z0-9_-]{8,}/g;
const MODEL_SUFFIX = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const MAX_ROUTER_REQUESTS = 8;
const MAX_STATUS_BYTES = 1024 * 1024;
const MAX_PROVIDERS = 256;

let activeRouterRequests = 0;

export function acquireRouterSlot(): (() => void) | null {
  if (activeRouterRequests >= MAX_ROUTER_REQUESTS) return null;

  activeRouterRequests += 1;
  let released = false;

  return () => {
    if (released) return;
    released = true;
    activeRouterRequests -= 1;
  };
}

export function isAllowedModel(model: string): boolean {
  if (typeof model !== 'string' || model.length > 160) return false;

  return ALLOWED_MODEL_PREFIXES.some((prefix) => {
    if (!model.startsWith(prefix)) return false;

    const suffix = model.slice(prefix.length);
    return MODEL_SUFFIX.test(suffix) && !suffix.includes('..');
  });
}

export function stripSecretsDeep<T>(value: T): T {
  const seen = new WeakMap<object, unknown>();

  function sanitize(input: unknown): unknown {
    if (typeof input === 'string') {
      return input.replace(SECRET_VALUE, '[REDACTED]');
    }

    if (input === null || typeof input !== 'object') return input;
    if (seen.has(input)) return seen.get(input);

    if (Array.isArray(input)) {
      const result: unknown[] = [];
      seen.set(input, result);

      for (const item of input) result.push(sanitize(item));
      return result;
    }

    const result: Record<string, unknown> = Object.create(null);
    seen.set(input, result);

    for (const [field, item] of Object.entries(input)) {
      if (SECRET_FIELD.test(field)) continue;
      if (/sk-[A-Za-z0-9_-]{8,}/.test(field)) continue;
      if (field === '__proto__' || field === 'prototype' || field === 'constructor') {
        continue;
      }

      result[field] = sanitize(item);
    }

    return result;
  }

  return sanitize(value) as T;
}

interface ReadOnlyDatabase {
  prepare(sql: string): {
    get(): unknown;
  };
  close(): void;
}

interface SQLiteModule {
  DatabaseSync: new (
    path: string,
    options: { readOnly: true },
  ) => ReadOnlyDatabase;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeApiKey(value: unknown): string | null {
  if (typeof value !== 'string') return null;

  const key = value.trim();
  if (!key || key.length > 4096 || !/^[\x21-\x7e]+$/.test(key)) return null;

  return key;
}

export function loadLocalRouterApiKey(): string | null {
  if (typeof window !== 'undefined') return null;

  try {
    const environmentKey = normalizeApiKey(process.env.NINE_ROUTER_API_KEY);
    if (environmentKey) return environmentKey;

    const appData = process.env.APPDATA;
    if (!appData) return null;

    // Deferred synchronous loading preserves the synchronous public API and
    // allows runtimes without node:sqlite to use the offline fallback.
    const getBuiltin = (process as unknown as { getBuiltinModule?: (id: string) => unknown }).getBuiltinModule;
    const sqliteMod = (typeof getBuiltin === 'function' ? getBuiltin('node:sqlite') : null) as SQLiteModule | null;
    if (!sqliteMod?.DatabaseSync) return null;
    const { DatabaseSync } = sqliteMod;
    const databasePath = join(appData, '9router', 'db', 'data.sqlite');
    const database = new DatabaseSync(databasePath, { readOnly: true });

    try {
      const row = database
        .prepare('SELECT key FROM apiKeys WHERE isActive = 1 LIMIT 1')
        .get();

      return isRecord(row) ? normalizeApiKey(row.key) : null;
    } finally {
      database.close();
    }
  } catch {
    return null;
  }
}

export async function readBoundedJson(
  body: ReadableStream<Uint8Array> | null,
  maximumBytes: number,
): Promise<unknown> {
  if (!body) throw new Error('MISSING_BODY');

  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let text = '';
  let completed = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        completed = true;
        break;
      }

      bytes += value.byteLength;
      if (bytes > maximumBytes) throw new RangeError('BODY_TOO_LARGE');
      text += decoder.decode(value, { stream: true });
    }

    text += decoder.decode();
    return JSON.parse(text) as unknown;
  } finally {
    if (!completed) void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

function publicString(value: unknown, maximumLength = 128): string | undefined {
  if (typeof value !== 'string') return undefined;

  const text = value.trim();
  if (!text || text.length > maximumLength || /[\u0000-\u001f\u007f]/.test(text)) {
    return undefined;
  }

  return text;
}

function mapProvider(value: unknown, index: number): RouterProviderInfo | null {
  if (!isRecord(value)) return null;

  const provider = publicString(value.provider) ?? 'unknown';
  const name = publicString(value.name) ?? publicString(value.displayName) ?? provider;
  const id = publicString(value.id) ?? `provider-${index + 1}`;
  const model = publicString(value.model, 160);
  const status =
    publicString(value.status, 64) ??
    publicString(value.testStatus, 64) ??
    (value.isActive === true || value.isActive === 1
      ? 'active'
      : value.isActive === false || value.isActive === 0
        ? 'inactive'
        : 'unknown');

  return {
    id,
    name,
    provider,
    ...(model ? { model } : {}),
    status,
  };
}

export function offlineRouterStatus(): RouterStatusResponse {
  return {
    online: false,
    mode: 'client-fallback',
    providers: [],
    checkedAt: new Date().toISOString(),
    message: '9Router offline - running in client-fallback mode',
  };
}

export async function fetchRouterStatus(
  requestSignal?: AbortSignal,
): Promise<RouterStatusResponse> {
  const release = acquireRouterSlot();
  if (!release) return offlineRouterStatus();

  try {
    const timeout = AbortSignal.timeout(3000);
    const signal = requestSignal
      ? AbortSignal.any([requestSignal, timeout])
      : timeout;

    const response = await fetch(`${ROUTER_ORIGIN}/api/providers`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      redirect: 'error',
      signal,
    });

    if (!response.ok || response.redirected) {
      void response.body?.cancel().catch(() => undefined);
      return offlineRouterStatus();
    }

    const payload = await readBoundedJson(response.body, MAX_STATUS_BYTES);
    const connections: unknown[] =
      isRecord(payload) && Array.isArray(payload.connections)
        ? payload.connections.slice(0, MAX_PROVIDERS)
        : [];

    const providers = stripSecretsDeep(connections)
      .map(mapProvider)
      .filter((provider): provider is RouterProviderInfo => provider !== null);

    return {
      online: true,
      mode: 'local-9router',
      providers,
      checkedAt: new Date().toISOString(),
    };
  } catch {
    return offlineRouterStatus();
  } finally {
    release();
  }
}

export function buildOfflineAgentReply(agentName: string, prompt: string): string {
  const name = stripSecretsDeep(agentName)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, 80) || 'Agent';

  const guidance = /\b(error|bug|debug|fix|exception|failed)\b/i.test(prompt)
    ? 'Start by reproducing the issue, checking the first error, and isolating the smallest failing example.'
    : /\b(study|exam|learn|review|practice)\b/i.test(prompt)
      ? 'Choose one learning goal, spend 25 minutes on it, then test your recall without looking at your notes.'
      : 'Break the task into small steps, choose the next actionable step, and verify the result before continuing.';

  return `${name} [Offline]: 9Router is unavailable. ${guidance} Reconnect to 9Router for a live AI response.`;
}
