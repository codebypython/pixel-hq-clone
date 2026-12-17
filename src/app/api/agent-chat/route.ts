import { NextResponse } from 'next/server';
import {
  ROUTER_ORIGIN,
  acquireRouterSlot,
  buildOfflineAgentReply,
  isAllowedModel,
  loadLocalRouterApiKey,
  readBoundedJson,
  stripSecretsDeep,
} from '../../../lib/server-router';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_BODY_BYTES = 64 * 1024;
const MAX_PROMPT_LENGTH = 4000;
const MAX_SYSTEM_PROMPT_LENGTH = 4000;
const MAX_AGENT_NAME_LENGTH = 80;
const MAX_SSE_EVENT_LENGTH = 128 * 1024;
const MAX_UPSTREAM_BYTES = 4 * 1024 * 1024;
const MAX_OUTPUT_LENGTH = 256 * 1024;
const CONNECTION_TIMEOUT_MS = 10_000;
const STREAM_TIMEOUT_MS = 120_000;

const SSE_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-store, no-transform',
  'X-Accel-Buffering': 'no',
  'X-Content-Type-Options': 'nosniff',
};

const ALLOWED_FIELDS = new Set(['model', 'prompt', 'agentName', 'systemPrompt']);
const encoder = new TextEncoder();
const DONE_EVENT = 'data: [DONE]\n\n';

interface ChatInput {
  model: string;
  prompt: string;
  agentName: string;
  systemPrompt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function errorResponse(error: string, status: number): NextResponse {
  return NextResponse.json(
    { error },
    { status, headers: { 'Cache-Control': 'no-store' } },
  );
}

function validateInput(value: unknown): ChatInput | null {
  if (!isRecord(value)) return null;
  if (Object.keys(value).some((field) => !ALLOWED_FIELDS.has(field))) return null;

  const { model, prompt, agentName = 'Agent', systemPrompt = '' } = value;

  if (typeof model !== 'string' || !isAllowedModel(model)) return null;

  if (
    typeof prompt !== 'string' ||
    !prompt.trim() ||
    prompt.length > MAX_PROMPT_LENGTH ||
    prompt.includes('\u0000')
  ) {
    return null;
  }

  if (
    typeof agentName !== 'string' ||
    !agentName.trim() ||
    agentName.length > MAX_AGENT_NAME_LENGTH ||
    /[\u0000-\u001f\u007f]/.test(agentName)
  ) {
    return null;
  }

  if (
    typeof systemPrompt !== 'string' ||
    systemPrompt.length > MAX_SYSTEM_PROMPT_LENGTH ||
    systemPrompt.includes('\u0000')
  ) {
    return null;
  }

  return {
    model,
    prompt: prompt.trim(),
    agentName: agentName.trim(),
    systemPrompt: systemPrompt.trim(),
  };
}

function deltaEvent(delta: string): string {
  return `data: ${JSON.stringify({ delta })}\n\n`;
}

function offlineEvents(input: ChatInput): string {
  const reply = buildOfflineAgentReply(input.agentName, input.prompt);
  return `${deltaEvent(reply)}data: ${JSON.stringify({ source: 'offline' })}\n\n${DONE_EVENT}`;
}

function offlineResponse(input: ChatInput): Response {
  return new Response(offlineEvents(input), {
    status: 200,
    headers: SSE_HEADERS,
  });
}

function upstreamPayload(input: ChatInput, responsesApi: boolean): object {
  const { model, prompt, systemPrompt } = input;

  if (responsesApi) {
    return {
      model,
      input: prompt,
      ...(systemPrompt ? { instructions: systemPrompt } : {}),
      store: false,
      stream: true,
    };
  }

  return {
    model,
    messages: [
      ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
      { role: 'user', content: prompt },
    ],
    stream: true,
  };
}

/**
 * Redact credential-shaped text across SSE delta boundaries. Keep incomplete
 * prefixes private until they can be distinguished from ordinary text.
 */
class StreamRedactor {
  private pending = '';
  private masking = false;

  constructor(private readonly apiKey: string) {}

  push(text: string, final = false): string {
    const input = this.pending + text;
    this.pending = '';

    let output = '';
    let index = 0;

    while (index < input.length) {
      const character = input[index];

      if (this.masking) {
        if (/[A-Za-z0-9_-]/.test(character)) {
          index += 1;
          continue;
        }
        this.masking = false;
      }

      if (input.startsWith(this.apiKey, index)) {
        output += '[REDACTED]';
        index += this.apiKey.length;
        continue;
      }

      if (input.startsWith('sk-', index)) {
        let end = index + 3;
        while (end < input.length && /[A-Za-z0-9_-]/.test(input[end])) {
          end += 1;
        }

        if (end - index >= 11) {
          output += '[REDACTED]';
          this.masking = end === input.length && !final;
          index = end;
          continue;
        }

        if (!final && end === input.length) {
          this.pending = input.slice(index);
          break;
        }
      }

      if (!final) {
        const remaining = input.length - index;
        const partialKey =
          remaining < this.apiKey.length &&
          this.apiKey.startsWith(input.slice(index));
        const partialPrefix = remaining < 3 && 'sk-'.startsWith(input.slice(index));

        if (partialKey || partialPrefix) {
          this.pending = input.slice(index);
          break;
        }
      }

      output += character;
      index += 1;
    }

    return output;
  }

  finish(): string {
    return this.push('', true);
  }
}

type UpstreamEvent =
  | { kind: 'delta'; text: string }
  | { kind: 'done' }
  | { kind: 'ignore' }
  | { kind: 'error' };

function parseUpstreamEvent(data: string, responsesApi: boolean): UpstreamEvent {
  if (data.trim() === '[DONE]') return { kind: 'done' };

  let payload: unknown;
  try {
    payload = JSON.parse(data) as unknown;
  } catch {
    return { kind: 'ignore' };
  }

  if (!isRecord(payload)) return { kind: 'ignore' };
  if (payload.error !== undefined) return { kind: 'error' };

  if (responsesApi) {
    if (payload.type === 'response.completed') return { kind: 'done' };
    if (
      payload.type === 'error' ||
      payload.type === 'response.failed' ||
      payload.type === 'response.incomplete'
    ) {
      return { kind: 'error' };
    }

    if (
      payload.type === 'response.output_text.delta' &&
      typeof payload.delta === 'string'
    ) {
      return { kind: 'delta', text: payload.delta };
    }

    return { kind: 'ignore' };
  }

  if (!Array.isArray(payload.choices)) return { kind: 'ignore' };

  const choice: unknown = payload.choices[0];
  if (!isRecord(choice)) return { kind: 'ignore' };

  if (isRecord(choice.delta) && typeof choice.delta.content === 'string') {
    return { kind: 'delta', text: choice.delta.content };
  }

  if (typeof choice.finish_reason === 'string') return { kind: 'done' };
  return { kind: 'ignore' };
}

/** Decode UTF-8 incrementally and assemble complete SSE events, including
 * multiline data fields and CRLF sequences split across network chunks. */
async function* readUpstreamEvents(
  body: ReadableStream<Uint8Array>,
  responsesApi: boolean,
): AsyncGenerator<UpstreamEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let buffer = '';
  let dataLines: string[] = [];
  let eventLength = 0;
  let totalBytes = 0;
  let completed = false;

  function consumeLine(line: string): UpstreamEvent | null {
    if (line === '') {
      if (dataLines.length === 0) {
        eventLength = 0;
        return null;
      }

      const data = dataLines.join('\n');
      dataLines = [];
      eventLength = 0;
      return parseUpstreamEvent(data, responsesApi);
    }

    eventLength += line.length + 1;
    if (eventLength > MAX_SSE_EVENT_LENGTH) throw new Error('EVENT_TOO_LARGE');

    if (line === 'data') {
      dataLines.push('');
    } else if (line.startsWith('data:')) {
      const data = line.slice(5);
      dataLines.push(data.startsWith(' ') ? data.slice(1) : data);
    }

    return null;
  }

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        completed = true;
        buffer += decoder.decode();
      } else {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_UPSTREAM_BYTES) throw new Error('STREAM_TOO_LARGE');
        buffer += decoder.decode(value, { stream: true });
      }

      let start = 0;
      for (let index = 0; index < buffer.length; index += 1) {
        const character = buffer[index];
        if (character !== '\r' && character !== '\n') continue;
        if (!done && character === '\r' && index === buffer.length - 1) break;

        const line = buffer.slice(start, index);
        if (character === '\r' && buffer[index + 1] === '\n') index += 1;
        start = index + 1;

        const event = consumeLine(line);
        if (event) yield event;
      }

      buffer = buffer.slice(start);
      if (buffer.length > MAX_SSE_EVENT_LENGTH) throw new Error('LINE_TOO_LARGE');

      if (done) {
        if (buffer) {
          const event = consumeLine(buffer);
          if (event) yield event;
        }

        const finalEvent = consumeLine('');
        if (finalEvent) yield finalEvent;
        break;
      }
    }
  } finally {
    if (!completed) void reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

function proxyResponse(
  body: ReadableStream<Uint8Array>,
  input: ChatInput,
  responsesApi: boolean,
  apiKey: string,
  upstreamController: AbortController,
  requestSignal: AbortSignal,
  release: () => void,
): Response {
  const redactor = new StreamRedactor(apiKey);
  const events = readUpstreamEvents(body, responsesApi);
  let sentDelta = false;
  let finished = false;
  let outputLength = 0;

  function cleanup(): void {
    if (finished) return;
    finished = true;
    upstreamController.abort();
    void events.return(undefined).catch(() => undefined);
    release();
  }

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (finished) return;

      function sendDelta(text: string): boolean {
        if (!text) return false;

        const clean = stripSecretsDeep(text);
        if (!clean) return false;

        controller.enqueue(encoder.encode(deltaEvent(clean)));
        sentDelta = true;
        return true;
      }

      function finish(success: boolean): void {
        if (finished) return;

        try {
          if (!requestSignal.aborted) {
            if (success) sendDelta(redactor.finish());

            if (!sentDelta) {
              controller.enqueue(encoder.encode(offlineEvents(input)));
            } else {
              controller.enqueue(encoder.encode(DONE_EVENT));
            }
          }

          controller.close();
        } finally {
          cleanup();
        }
      }

      try {
        while (!finished) {
          const result = await events.next();
          if (finished) return;

          if (result.done) {
            finish(true);
            return;
          }

          const event = result.value;
          if (event.kind === 'done') {
            finish(true);
            return;
          }

          if (event.kind === 'error') {
            finish(false);
            return;
          }

          if (event.kind !== 'delta' || !event.text) continue;

          outputLength += event.text.length;
          if (outputLength > MAX_OUTPUT_LENGTH) {
            finish(false);
            return;
          }

          if (sendDelta(redactor.push(event.text))) return;
        }
      } catch {
        if (!finished) finish(false);
      }
    },

    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    status: 200,
    headers: SSE_HEADERS,
  });
}

export async function POST(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const origin = request.headers.get('origin');
  const hostHeader = request.headers.get('host');
  const isLoopback = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]';
  let originAllowed = origin === null || origin === url.origin;
  if (!originAllowed && origin) {
    try {
      const originUrl = new URL(origin);
      const expectedHost = hostHeader || url.host;
      if (originUrl.host === expectedHost) {
        originAllowed = true;
      } else if (
        originUrl.port === url.port &&
        isLoopback(originUrl.hostname) &&
        isLoopback(url.hostname)
      ) {
        originAllowed = true;
      }
    } catch {
      originAllowed = false;
    }
  }

  if (!originAllowed || request.headers.get('sec-fetch-site') === 'cross-site') {
    return errorResponse('Forbidden origin', 403);
  }

  if (url.search !== '') return errorResponse('Invalid request', 400);

  const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return errorResponse('Expected application/json', 415);
  }

  const contentEncoding = request.headers.get('content-encoding');
  if (contentEncoding && contentEncoding.toLowerCase() !== 'identity') {
    return errorResponse('Unsupported content encoding', 415);
  }

  const contentLength = request.headers.get('content-length');
  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) return errorResponse('Invalid request', 400);
    if (Number(contentLength) > MAX_BODY_BYTES) {
      return errorResponse('Request body too large', 413);
    }
  }

  let raw: unknown;
  try {
    raw = await readBoundedJson(request.body, MAX_BODY_BYTES);
  } catch (error: unknown) {
    if (error instanceof RangeError) return errorResponse('Request body too large', 413);
    return errorResponse('Invalid JSON', 400);
  }

  const input = validateInput(raw);
  if (!input) return errorResponse('Invalid model or chat input', 400);

  const release = acquireRouterSlot();
  if (!release) return offlineResponse(input);

  const apiKey = loadLocalRouterApiKey();
  if (!apiKey) {
    release();
    return offlineResponse(input);
  }

  const responsesApi = input.model.startsWith('huynhhao/');
  const endpoint = responsesApi
    ? `${ROUTER_ORIGIN}/v1/responses`
    : `${ROUTER_ORIGIN}/v1/chat/completions`;

  const upstreamController = new AbortController();
  const connectionTimer = setTimeout(
    () => upstreamController.abort(),
    CONNECTION_TIMEOUT_MS,
  );
  const streamTimer = setTimeout(
    () => upstreamController.abort(),
    STREAM_TIMEOUT_MS,
  );

  const cancelUpstream = (): void => {
    upstreamController.abort();
  };

  const releaseResources = (): void => {
    clearTimeout(connectionTimer);
    clearTimeout(streamTimer);
    request.signal.removeEventListener('abort', cancelUpstream);
    release();
  };

  request.signal.addEventListener('abort', cancelUpstream, { once: true });
  if (request.signal.aborted) cancelUpstream();

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(upstreamPayload(input, responsesApi)),
      cache: 'no-store',
      redirect: 'error',
      signal: upstreamController.signal,
    });

    clearTimeout(connectionTimer);

    const responseType = response.headers
      .get('content-type')
      ?.split(';')[0]
      .trim()
      .toLowerCase();

    if (
      !response.ok ||
      response.redirected ||
      !response.body ||
      responseType !== 'text/event-stream'
    ) {
      void response.body?.cancel().catch(() => undefined);
      upstreamController.abort();
      releaseResources();
      return offlineResponse(input);
    }

    return proxyResponse(
      response.body,
      input,
      responsesApi,
      apiKey,
      upstreamController,
      request.signal,
      releaseResources,
    );
  } catch {
    upstreamController.abort();
    releaseResources();
    return offlineResponse(input);
  }
}
