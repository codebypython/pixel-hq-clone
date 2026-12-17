import type { YouTubeTrack } from './types';

const YOUTUBE_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;
const EMBED_PATH_PATTERN = /^\/embed\/([a-zA-Z0-9_-]{11})\/?$/;
const SHORTS_PATH_PATTERN = /^\/shorts\/([a-zA-Z0-9_-]{11})\/?$/;
const SHORT_LINK_PATTERN = /^\/([a-zA-Z0-9_-]{11})\/?$/;

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
]);

const SHORT_LINK_HOSTS = new Set(['youtu.be', 'www.youtu.be']);

const NO_COOKIE_HOSTS = new Set([
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

const NO_COOKIE_EMBED_BASE = 'https://www.youtube-nocookie.com/embed/';

/** Extracts a video ID only from supported YouTube URLs or a bare ID. */
export function extractYouTubeId(input: string): string | null {
  const value = input.trim();
  if (!value) return null;

  if (YOUTUBE_ID_PATTERN.test(value)) return value;

  // Reject control characters and backslashes before URL normalization.
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return null;

  let url: URL;

  try {
    const candidate = /^https?:\/\//i.test(value)
      ? value
      : `https://${value}`;
    url = new URL(candidate);
  } catch {
    return null;
  }

  if (
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.username !== '' ||
    url.password !== '' ||
    url.port !== ''
  ) {
    return null;
  }

  const hostname = url.hostname.toLowerCase();
  let id: string | null = null;

  if (SHORT_LINK_HOSTS.has(hostname)) {
    id = SHORT_LINK_PATTERN.exec(url.pathname)?.[1] ?? null;
  } else if (YOUTUBE_HOSTS.has(hostname)) {
    if (url.pathname === '/watch' || url.pathname === '/watch/') {
      const ids = url.searchParams.getAll('v');
      if (ids.length !== 1) return null;
      id = ids[0] ?? null;
    } else {
      id = SHORTS_PATH_PATTERN.exec(url.pathname)?.[1]
        ?? EMBED_PATH_PATTERN.exec(url.pathname)?.[1]
        ?? null;
    }
  } else if (NO_COOKIE_HOSTS.has(hostname)) {
    id = EMBED_PATH_PATTERN.exec(url.pathname)?.[1] ?? null;
  }

  return id !== null && YOUTUBE_ID_PATTERN.test(id) ? id : null;
}

/** Builds canonical watch and privacy-enhanced embed URLs without network I/O. */
export function buildYouTubeTrack(
  urlOrId: string,
  customTitle?: string,
): { ok: true; track: YouTubeTrack } | { ok: false; error: string } {
  const id = extractYouTubeId(urlOrId);

  if (!id) {
    return {
      ok: false,
      error: 'Enter a valid YouTube video URL or an 11-character video ID.',
    };
  }

  const track: YouTubeTrack = {
    id,
    title: customTitle?.trim() || `YouTube — ${id}`,
    url: `https://www.youtube.com/watch?v=${id}`,
    embedUrl: `${NO_COOKIE_EMBED_BASE}${id}?rel=0`,
  };

  return { ok: true, track };
}

/**
 * Allows only canonical HTTPS privacy-enhanced embed URLs, either without
 * parameters or with the exact rel=0 parameter emitted by buildYouTubeTrack.
 * Rejects alternate origins, credentials, ports, fragments and extra options.
 */
export function isSafeNoCookieEmbedUrl(url: string): boolean {
  if (!url.startsWith(NO_COOKIE_EMBED_BASE)) return false;

  const suffix = url.slice(NO_COOKIE_EMBED_BASE.length);
  const id = suffix.endsWith('?rel=0') ? suffix.slice(0, -6) : suffix;

  return (
    id.length === 11 &&
    YOUTUBE_ID_PATTERN.test(id) &&
    (url === `${NO_COOKIE_EMBED_BASE}${id}` ||
      url === `${NO_COOKIE_EMBED_BASE}${id}?rel=0`)
  );
}
