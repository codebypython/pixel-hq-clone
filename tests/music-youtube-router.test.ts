// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { CHIPTUNE_PRESETS, PixelAudioEngine } from '../src/lib/music-engine';
import {
  buildYouTubeTrack,
  extractYouTubeId,
  isSafeNoCookieEmbedUrl,
} from '../src/lib/youtube';
import {
  buildOfflineAgentReply,
  isAllowedModel,
  stripSecretsDeep,
} from '../src/lib/server-router';

describe('CHIPTUNE_PRESETS', () => {
  it('exports all three presets with the expected IDs, names and tempos', () => {
    expect(CHIPTUNE_PRESETS.map(({ id, name, bpm }) => ({ id, name, bpm })))
      .toEqual([
        { id: 'lofi-8bit', name: 'Lo-fi 8-bit', bpm: 76 },
        { id: 'cyber-sprint', name: 'Cyber Sprint', bpm: 118 },
        { id: 'night-study', name: 'Night Study', bpm: 62 },
      ]);
  });

  it('provides unique IDs and non-empty descriptions', () => {
    const ids = CHIPTUNE_PRESETS.map(({ id }) => id);
    expect(new Set(ids).size).toBe(CHIPTUNE_PRESETS.length);

    for (const preset of CHIPTUNE_PRESETS) {
      expect(preset.description.trim().length).toBeGreaterThan(0);
      expect(Number.isFinite(preset.bpm)).toBe(true);
      expect(preset.bpm).toBeGreaterThan(0);
    }
  });
});

describe('PixelAudioEngine in Node', () => {
  it('initializes and shuts down without browser audio globals', async () => {
    expect(typeof window).toBe('undefined');
    expect(typeof AudioContext).toBe('undefined');

    const engine = new PixelAudioEngine();

    expect(() => engine.stopAll()).not.toThrow();
    await expect(engine.dispose()).resolves.toBeUndefined();
  });

  it('supports repeated stopAll and dispose calls without an audio context', async () => {
    const engine = new PixelAudioEngine();

    expect(() => {
      engine.stopAll();
      engine.stopAll();
      engine.stopChiptune();
    }).not.toThrow();

    await expect(engine.dispose()).resolves.toBeUndefined();
    expect(() => engine.stopAll()).not.toThrow();
    await expect(engine.dispose()).resolves.toBeUndefined();
  });

  it('allows silent ambient channels and volume changes before initialization', async () => {
    const engine = new PixelAudioEngine();

    expect(() => {
      engine.setAllAmbient({
        rain: 0,
        cafe: 0,
        ocean: 0,
        brown: 0,
        keystrokes: 0,
      });
      engine.setAmbientChannel('rain', -1);
      engine.setAmbientChannel('ocean', Number.NaN);
      engine.setChiptuneVolume(0.5);
      engine.setChiptuneVolume(2);
      engine.setChiptuneVolume(Number.NaN);
      engine.stopAll();
    }).not.toThrow();

    await expect(engine.dispose()).resolves.toBeUndefined();
  });

  it('reports a controlled browser-only error when audio is explicitly requested', async () => {
    const engine = new PixelAudioEngine();
    const message = 'Web Audio is only available in a browser.';

    expect(() => engine.ensureContext()).toThrow(message);
    expect(() => engine.startChiptune('lofi-8bit', 0.5)).toThrow(message);
    expect(() => engine.setAmbientChannel('rain', 0.5)).toThrow(message);

    expect(() => engine.stopAll()).not.toThrow();
    await expect(engine.dispose()).resolves.toBeUndefined();
  });
});

const videoId = 'dQw4w9WgXcQ';
const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
const embedBase = 'https://www.youtube-nocookie.com/embed/';
const embedUrl = `${embedBase}${videoId}?rel=0`;

const validYouTubeInputs = [
  videoId,
  `  ${videoId}  `,
  watchUrl,
  `https://youtube.com/watch?v=${videoId}&t=42s`,
  `https://www.youtube.com/watch?list=example&v=${videoId}`,
  `https://m.youtube.com/watch?v=${videoId}`,
  `https://music.youtube.com/watch?v=${videoId}`,
  `https://youtu.be/${videoId}`,
  `https://youtu.be/${videoId}?si=example`,
  `youtu.be/${videoId}`,
  `https://www.youtube.com/shorts/${videoId}`,
  `https://youtube.com/shorts/${videoId}/`,
  `https://www.youtube.com/embed/${videoId}`,
  `https://youtube-nocookie.com/embed/${videoId}`,
  embedUrl,
];

const invalidYouTubeInputs = [
  '',
  '   ',
  'short',
  '1234567890',
  '123456789012',
  'abcdefghij!',
  'javascript:alert(1)',
  `javascript:alert('${videoId}')`,
  `data:text/plain,${videoId}`,
  `https://example.com/watch?v=${videoId}`,
  `https://youtube.com.example.com/watch?v=${videoId}`,
  `https://notyoutube.com/watch?v=${videoId}`,
  `https://youtu.be.example.com/${videoId}`,
  `https://www.youtube.com@evil.example/watch?v=${videoId}`,
  `https://user:pass@www.youtube.com/watch?v=${videoId}`,
  `https://www.youtube.com:8080/watch?v=${videoId}`,
  'https://www.youtube.com/watch',
  'https://www.youtube.com/watch?v=short',
  'https://youtu.be/short',
  'https://www.youtube.com/shorts/short',
  'https://www.youtube.com/embed/short',
  `https://www.youtube.com/watch?v=${videoId}&v=${videoId}`,
  `https://www.youtube.com/channel/${videoId}`,
  `https://youtu.be/${videoId}/extra`,
  `https://www.youtube-nocookie.com/watch?v=${videoId}`,
  `https://www.youtube.com/wa\ntch?v=${videoId}`,
  `https://www.youtube.com\\watch?v=${videoId}`,
];

describe('extractYouTubeId', () => {
  it.each(validYouTubeInputs)('extracts the video ID from %s', (input) => {
    expect(extractYouTubeId(input)).toBe(videoId);
  });

  it('accepts an 11-character ID containing hyphens and underscores', () => {
    expect(extractYouTubeId('aB_-1234567')).toBe('aB_-1234567');
  });

  it.each(invalidYouTubeInputs)('rejects invalid input: %s', (input) => {
    expect(extractYouTubeId(input)).toBeNull();
  });
});

describe('buildYouTubeTrack', () => {
  it.each(validYouTubeInputs)('canonicalizes %s into a privacy-enhanced track', (input) => {
    const result = buildYouTubeTrack(input);

    expect(result).toEqual({
      ok: true,
      track: {
        id: videoId,
        title: `YouTube — ${videoId}`,
        url: watchUrl,
        embedUrl,
      },
    });

    if (!result.ok) throw new Error(result.error);

    expect(isSafeNoCookieEmbedUrl(result.track.embedUrl)).toBe(true);
  });

  it('trims a custom title and discards source URL parameters', () => {
    const result = buildYouTubeTrack(
      `https://youtu.be/${videoId}?autoplay=1&start=30`,
      '  Focus Music  ',
    );

    expect(result).toEqual({
      ok: true,
      track: {
        id: videoId,
        title: 'Focus Music',
        url: watchUrl,
        embedUrl,
      },
    });
  });

  it('uses the default title when the custom title is blank', () => {
    const result = buildYouTubeTrack(videoId, '   ');

    expect(result).toMatchObject({
      ok: true,
      track: { title: `YouTube — ${videoId}` },
    });
  });

  it.each(invalidYouTubeInputs)('returns an error without a track for %s', (input) => {
    expect(buildYouTubeTrack(input)).toEqual({
      ok: false,
      error: 'Enter a valid YouTube video URL or an 11-character video ID.',
    });
  });
});

describe('isSafeNoCookieEmbedUrl', () => {
  it('accepts the exact canonical embed URL emitted by buildYouTubeTrack', () => {
    expect(isSafeNoCookieEmbedUrl(embedUrl)).toBe(true);
  });

  it('accepts a canonical privacy-enhanced embed without query parameters', () => {
    expect(isSafeNoCookieEmbedUrl(`${embedBase}${videoId}`)).toBe(true);
  });

  it.each([
    '',
    videoId,
    watchUrl,
    'javascript:alert(1)',
    `http://www.youtube-nocookie.com/embed/${videoId}?rel=0`,
    `https://youtube-nocookie.com/embed/${videoId}?rel=0`,
    `https://www.youtube.com/embed/${videoId}?rel=0`,
    `https://www.youtube-nocookie.com.example.com/embed/${videoId}?rel=0`,
    `https://example.com/embed/${videoId}?rel=0`,
    `https://user:pass@www.youtube-nocookie.com/embed/${videoId}?rel=0`,
    `https://www.youtube-nocookie.com:443/embed/${videoId}?rel=0`,
    `${embedBase}short?rel=0`,
    `${embedBase}${videoId}x?rel=0`,
    `${embedBase}${videoId}/`,
    `${embedBase}${videoId}?rel=1`,
    `${embedBase}${videoId}?autoplay=1`,
    `${embedUrl}&autoplay=1`,
    `${embedUrl}&rel=0`,
    `${embedUrl}#fragment`,
    ` ${embedUrl}`,
    `${embedUrl} `,
  ])('rejects unsafe or noncanonical embed URL: %s', (url) => {
    expect(isSafeNoCookieEmbedUrl(url)).toBe(false);
  });
});

describe('isAllowedModel', () => {
  it.each([
    'huynhhao/gpt-6.3-astra',
    'xpiki-claude/claude-opus-5',
    'xpiki-gpt/gpt-5',
    'api-gemini/gemini-2.5-pro',
    'api-groq/llama-3.3-70b-versatile',
    'freemodel/model_v1:latest',
  ])('accepts an allowed model: %s', (model) => {
    expect(isAllowedModel(model)).toBe(true);
  });

  it.each([
    '',
    'gpt-6.3-astra',
    'unknown/gpt-6.3-astra',
    'arbitrary/claude-opus-5',
    'openai/gpt-5',
    'anthropic/claude-opus-5',
    'evil-huynhhao/gpt-6.3-astra',
    'huynhhao-evil/gpt-6.3-astra',
    'HUYNHHAO/gpt-6.3-astra',
    'huynhhao/',
    'huynhhao//gpt-5',
    'huynhhao/../gpt-5',
    'huynhhao/model..name',
    'huynhhao/model/extra',
    'huynhhao/.hidden',
    'huynhhao/-model',
    'huynhhao/model name',
    'huynhhao/model?option=1',
    'huynhhao/model#fragment',
    ' huynhhao/gpt-5',
    'huynhhao/gpt-5 ',
    'https://example.com/model',
  ])('rejects unknown prefixes or malformed model identifiers: %s', (model) => {
    expect(isAllowedModel(model)).toBe(false);
  });

  it('enforces the 128-character model suffix limit', () => {
    expect(isAllowedModel(`huynhhao/${'a'.repeat(128)}`)).toBe(true);
    expect(isAllowedModel(`huynhhao/${'a'.repeat(129)}`)).toBe(false);
    expect(isAllowedModel(`huynhhao/${'a'.repeat(200)}`)).toBe(false);
  });
});

describe('stripSecretsDeep', () => {
  it('removes sensitive fields recursively while preserving public data', () => {
    const input = {
      name: 'Local Router',
      apiKey: 'private-api-value',
      providers: [
        {
          id: 'provider-1',
          token: 'private-token-value',
          config: {
            secret: 'private-secret-value',
            authorization: 'Bearer private-auth-value',
            password: 'private-password-value',
            model: 'huynhhao/gpt-6.3-astra',
            enabled: true,
          },
        },
      ],
      metadata: { count: 1, active: false, note: null },
    };

    const sanitized = stripSecretsDeep(input);

    expect(sanitized).toEqual({
      name: 'Local Router',
      providers: [
        {
          id: 'provider-1',
          config: {
            model: 'huynhhao/gpt-6.3-astra',
            enabled: true,
          },
        },
      ],
      metadata: { count: 1, active: false, note: null },
    });

    expect(sanitized).not.toBe(input);
    expect(sanitized.providers).not.toBe(input.providers);
    expect(input.apiKey).toBe('private-api-value');
    expect(input.providers[0]?.config.password).toBe('private-password-value');
  });

  it('removes sensitive field names case-insensitively', () => {
    expect(stripSecretsDeep({
      API_KEY: 'hidden',
      accessToken: 'hidden',
      clientSecret: 'hidden',
      Authorization: 'hidden',
      PASSWORD: 'hidden',
      credentials: { value: 'hidden' },
      provider: 'public-provider',
    })).toEqual({ provider: 'public-provider' });
  });

  it('redacts sk- strings in nested values, arrays and surrounding text', () => {
    const input = {
      message: 'Before sk-abcdefgh12345678 after',
      items: [
        'sk-12345678',
        'safe text',
        { description: 'First sk-test_123456 and second sk-test-987654.' },
      ],
    };

    expect(stripSecretsDeep(input)).toEqual({
      message: 'Before [REDACTED] after',
      items: [
        '[REDACTED]',
        'safe text',
        { description: 'First [REDACTED] and second [REDACTED].' },
      ],
    });

    expect(input.message).toBe('Before sk-abcdefgh12345678 after');
  });

  it('redacts standalone secret strings and preserves ordinary primitives', () => {
    expect(stripSecretsDeep('sk-abcdefgh')).toBe('[REDACTED]');
    expect(stripSecretsDeep('ordinary text')).toBe('ordinary text');
    expect(stripSecretsDeep(null)).toBeNull();
    expect(stripSecretsDeep(false)).toBe(false);
    expect(stripSecretsDeep(0)).toBe(0);
  });

  it('drops secret-bearing property names and prototype-related fields', () => {
    const input = {
      ['__proto__']: { polluted: true },
      constructor: 'hidden',
      prototype: 'hidden',
      'sk-abcdefgh12345678': 'hidden',
      status: 'active',
    };

    const sanitized = stripSecretsDeep(input);

    expect(sanitized).toEqual({ status: 'active' });
    expect(Object.getPrototypeOf(sanitized)).toBeNull();
  });

  it('sanitizes circular references without recursion errors', () => {
    const input: {
      name: string;
      token: string;
      self?: unknown;
    } = {
      name: 'Provider',
      token: 'hidden',
    };
    input.self = input;

    const sanitized = stripSecretsDeep(input);

    expect(sanitized).not.toBe(input);
    expect(sanitized.self).toBe(sanitized);
    expect(sanitized.name).toBe('Provider');
    expect(sanitized).not.toHaveProperty('token');
  });
});

describe('buildOfflineAgentReply', () => {
  it('returns an explicit offline response with actionable general guidance', () => {
    expect(buildOfflineAgentReply('Codex', 'Plan my next task')).toBe(
      'Codex [Offline]: 9Router is unavailable. ' +
      'Break the task into small steps, choose the next actionable step, and verify the result before continuing. ' +
      'Reconnect to 9Router for a live AI response.',
    );
  });

  it.each(['error', 'bug', 'debug', 'fix', 'exception', 'failed'])
    ('provides debugging guidance for %s prompts', (keyword) => {
      const reply = buildOfflineAgentReply('Claude', `Help with this ${keyword}`);

      expect(reply).toContain('Claude [Offline]: 9Router is unavailable.');
      expect(reply).toContain(
        'Start by reproducing the issue, checking the first error, and isolating the smallest failing example.',
      );
      expect(reply).toContain('Reconnect to 9Router for a live AI response.');
    });

  it.each(['study', 'exam', 'learn', 'review', 'practice'])
    ('provides study guidance for %s prompts', (keyword) => {
      const reply = buildOfflineAgentReply('Pi', `Help me ${keyword}`);

      expect(reply).toContain('Pi [Offline]: 9Router is unavailable.');
      expect(reply).toContain(
        'Choose one learning goal, spend 25 minutes on it, then test your recall without looking at your notes.',
      );
    });

  it('matches keywords case-insensitively and prioritizes debugging guidance', () => {
    const reply = buildOfflineAgentReply('Hermes', 'REVIEW this BUG');

    expect(reply).toContain('Start by reproducing the issue');
    expect(reply).not.toContain('Choose one learning goal');
  });

  it('uses Agent as the fallback for an empty or whitespace-only name', () => {
    expect(buildOfflineAgentReply('', '')).toMatch(/^Agent \[Offline\]:/);
    expect(buildOfflineAgentReply('  \n\t  ', 'Hello')).toMatch(/^Agent \[Offline\]:/);
  });

  it('normalizes agent names and limits them to 80 characters', () => {
    const normalized = buildOfflineAgentReply('  Pixel\nAgent  ', 'Hello');
    const truncated = buildOfflineAgentReply('A'.repeat(100), 'Hello');

    expect(normalized).toContain('Pixel Agent [Offline]:');
    expect(normalized).not.toContain('\n');
    expect(truncated.startsWith(`${'A'.repeat(80)} [Offline]:`)).toBe(true);
  });

  it('redacts secrets in the agent name and does not echo the prompt', () => {
    const reply = buildOfflineAgentReply(
      'Codex sk-abcdefgh12345678',
      'Debug private-project-reference with sk-9876543210abcdef',
    );

    expect(reply).toContain('Codex [REDACTED] [Offline]:');
    expect(reply).not.toContain('sk-abcdefgh12345678');
    expect(reply).not.toContain('sk-9876543210abcdef');
    expect(reply).not.toContain('private-project-reference');
    expect(reply).toContain('Start by reproducing the issue');
  });
});
