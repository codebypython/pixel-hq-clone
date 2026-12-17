type ToolError = { ok: false; error: string };
type ToolResult<T extends object> = ({ ok: true } & T) | ToolError;

type JsonToolResult = ToolResult<{
  formatted: string;
  minified: string;
  stats: string;
}>;

type JwtToolResult = ToolResult<{
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  expLabel: string;
  warning: string;
}>;

type RegexMatch = { match: string; index: number; groups: string[] };
type RegexToolResult = ToolResult<{ matches: RegexMatch[] }>;

export type CodecMode =
  | 'base64-encode'
  | 'base64-decode'
  | 'url-encode'
  | 'url-decode';

type CodecToolResult = ToolResult<{ output: string }>;

type TimestampToolResult = ToolResult<{
  unixSec: number;
  unixMs: number;
  iso: string;
  localVi: string;
  relative: string;
}>;

type ColorToolResult = ToolResult<{
  hex: string;
  rgb: string;
  hsl: string;
  contrastOnWhite: number;
  contrastOnDark: number;
}>;

const MAX_INPUT_LENGTH = 100_000;
const MAX_OUTPUT_LENGTH = 500_000;
const MAX_JSON_DEPTH = 64;
const MAX_REGEX_LENGTH = 200;
const MAX_SAMPLE_LENGTH = 10_000;
const MAX_REGEX_MATCHES = 100;
const MAX_MARKDOWN_LENGTH = 200_000;
const MAX_LINK_LENGTH = 2_048;

function failure(error: string): ToolError {
  return { ok: false, error };
}

function inputLimitError(): ToolError {
  return failure(`Dữ liệu đầu vào không được vượt quá ${MAX_INPUT_LENGTH} ký tự.`);
}

function outputLimitError(): ToolError {
  return failure(`Kết quả vượt quá giới hạn ${MAX_OUTPUT_LENGTH} ký tự.`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Check nesting before parsing or pretty-printing, without counting delimiters in strings.
function hasBoundedJsonDepth(input: string): boolean {
  let depth = 0;
  let quoted = false;
  let escaped = false;

  for (const char of input) {
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }

    if (char === '"') quoted = true;
    else if (char === '{' || char === '[') {
      depth += 1;
      if (depth > MAX_JSON_DEPTH) return false;
    } else if (char === '}' || char === ']') {
      depth -= 1;
      if (depth < 0) return false;
    }
  }

  return depth === 0 && !quoted;
}

// Estimate the exact pretty-print expansion from compact JSON before allocating it.
function prettyJsonFits(compact: string, indent: number, budget: number): boolean {
  let size = compact.length;
  if (size > budget) return false;
  if (indent === 0) return true;

  let depth = 0;
  let quoted = false;
  let escaped = false;

  for (let i = 0; i < compact.length; i += 1) {
    const char = compact[i];
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
      continue;
    }

    if (char === '"') {
      quoted = true;
    } else if (char === '{' || char === '[') {
      depth += 1;
      if (compact[i + 1] !== '}' && compact[i + 1] !== ']') {
        size += 1 + depth * indent;
      }
    } else if (char === '}' || char === ']') {
      depth -= 1;
      if (compact[i - 1] !== '{' && compact[i - 1] !== '[') {
        size += 1 + depth * indent;
      }
    } else if (char === ',') {
      size += 1 + depth * indent;
    } else if (char === ':') {
      size += 1;
    }

    if (size > budget) return false;
  }

  return true;
}

export function formatJsonTool(input: string, indent = 2): JsonToolResult {
  try {
    if (input.length > MAX_INPUT_LENGTH) return inputLimitError();
    if (!input.trim()) return failure('Vui lòng nhập JSON.');
    if (!Number.isInteger(indent) || indent < 0 || indent > 10) {
      return failure('Độ thụt lề phải là số nguyên từ 0 đến 10.');
    }
    if (!hasBoundedJsonDepth(input)) {
      return failure(`JSON không hợp lệ hoặc vượt quá ${MAX_JSON_DEPTH} cấp lồng nhau.`);
    }

    const value: unknown = JSON.parse(input, (_key: string, item: unknown): unknown => {
      if (typeof item === 'number' && !Number.isFinite(item)) {
        throw new RangeError('JSON_NUMBER_RANGE');
      }
      return item;
    });
    const minified = JSON.stringify(value);
    if (typeof minified !== 'string') return failure('JSON không hợp lệ.');
    if (!prettyJsonFits(minified, indent, MAX_OUTPUT_LENGTH - minified.length)) {
      return outputLimitError();
    }

    const formatted = JSON.stringify(value, null, indent);
    const encoder = new TextEncoder();
    const bytes = encoder.encode(minified).length;
    const lines = formatted.split('\n').length;
    const kind = Array.isArray(value)
      ? `Mảng: ${value.length} phần tử`
      : isRecord(value)
        ? `Đối tượng: ${Object.keys(value).length} khóa`
        : value === null
          ? 'null'
          : typeof value;
    const stats = `${kind} · ${lines} dòng · ${minified.length} ký tự · ${bytes} byte UTF-8 (rút gọn)`;
    if (formatted.length + minified.length + stats.length > MAX_OUTPUT_LENGTH) {
      return outputLimitError();
    }
    return { ok: true, formatted, minified, stats };
  } catch {
    return failure('JSON không hợp lệ hoặc chứa số ngoài phạm vi hỗ trợ.');
  }
}

function encodeBase64Utf8(input: string): string {
  // TextEncoder replaces isolated surrogates. Reject them rather than silently losing data.
  assertValidUnicode(input);
  const bytes = new TextEncoder().encode(input);
  const chunks: string[] = [];
  const chunkSize = 8_192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(chunks.join(''));
}

function assertValidUnicode(input: string): void {
  for (let i = 0; i < input.length; i += 1) {
    const unit = input.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = input.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        throw new TypeError('INVALID_UNICODE');
      }
      i += 1;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      throw new TypeError('INVALID_UNICODE');
    }
  }
}

function decodeBase64Utf8(input: string, urlSafe = false): string {
  const source = urlSafe ? input : input.replace(/[\t\n\r ]/g, '');
  const alphabet = urlSafe ? /^[A-Za-z0-9_-]*={0,2}$/ : /^[A-Za-z0-9+/]*={0,2}$/;
  if (!alphabet.test(source)) throw new TypeError('INVALID_BASE64');

  const normalized = urlSafe ? source.replace(/-/g, '+').replace(/_/g, '/') : source;
  const bare = normalized.replace(/={1,2}$/, '');
  if (bare.length % 4 === 1) throw new TypeError('INVALID_BASE64_LENGTH');
  const padded = bare + '='.repeat((4 - (bare.length % 4)) % 4);
  if (normalized.includes('=') && normalized !== padded) {
    throw new TypeError('INVALID_BASE64_PADDING');
  }

  const binary = atob(padded);
  if (btoa(binary) !== padded) throw new TypeError('NON_CANONICAL_BASE64');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
}

function decodeJwtObject(segment: string): Record<string, unknown> {
  if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new TypeError('INVALID_JWT_SEGMENT');
  }
  const text = decodeBase64Utf8(segment, true);
  if (!hasBoundedJsonDepth(text)) throw new TypeError('INVALID_JWT_JSON');
  const value: unknown = JSON.parse(text, (_key: string, item: unknown): unknown => {
    if (typeof item === 'number' && !Number.isFinite(item)) {
      throw new RangeError('JWT_NUMBER_RANGE');
    }
    return item;
  });
  if (!isRecord(value)) throw new TypeError('INVALID_JWT_OBJECT');
  return value;
}

export function decodeJwtTool(token: string): JwtToolResult {
  try {
    if (token.length > MAX_INPUT_LENGTH) return inputLimitError();
    const parts = token.trim().split('.');
    if (parts.length !== 3) {
      return failure('JWT phải có đúng ba phần: header.payload.signature.');
    }
    const [headerPart = '', payloadPart = '', signaturePart = ''] = parts;
    if (!/^[A-Za-z0-9_-]*$/.test(signaturePart)) {
      return failure('Phần chữ ký JWT không đúng định dạng base64url.');
    }

    const header = decodeJwtObject(headerPart);
    const payload = decodeJwtObject(payloadPart);
    const exp = payload.exp;
    let expLabel = 'Không có trường exp.';
    if (exp !== undefined) {
      if (typeof exp !== 'number' || !Number.isFinite(exp)) {
        expLabel = 'Trường exp không hợp lệ.';
      } else {
        const expiration = new Date(exp * 1_000);
        if (!Number.isFinite(expiration.getTime())) {
          expLabel = 'Trường exp nằm ngoài phạm vi ngày hỗ trợ.';
        } else {
          const state = expiration.getTime() <= Date.now() ? 'Đã hết hạn' : 'Chưa hết hạn';
          expLabel = `${state} theo exp: ${expiration.toISOString()}`;
        }
      }
    }

    const warning = 'Chỉ giải mã; chữ ký KHÔNG được xác minh (signature is NOT verified). Không sử dụng dữ liệu này để xác thực hoặc phân quyền.';
    return { ok: true, header, payload, expLabel, warning };
  } catch {
    return failure('JWT không hợp lệ. Hãy kiểm tra base64url, UTF-8 và JSON của header và payload.');
  }
}

// Native RegExp has no synchronous cancellation API. Restrict its grammar before execution.
// Repeated groups, backreferences, lookarounds and multiple variable repetitions in
// one branch are rejected, rather than relying on a timeout after a blocking exec().
function validateRegexSafety(pattern: string, flags: string): string | null {
  if (pattern.length > MAX_REGEX_LENGTH) {
    return `Biểu thức không được vượt quá ${MAX_REGEX_LENGTH} ký tự.`;
  }
  if (flags.length > 8 || !/^[dgimsuy]*$/.test(flags) || new Set(flags).size !== flags.length) {
    return 'Cờ regex không hợp lệ hoặc bị lặp. Các cờ hỗ trợ: d, g, i, m, s, u, y.';
  }

  const unsafe = 'Biểu thức quá phức tạp để chạy an toàn. Hãy rút gọn nhóm, nhánh hoặc phép lặp.';
  let inClass = false;
  let groupDepth = 0;
  let variableRepeats = 0;
  let fixedWidth = 0;
  let branches = 1;
  let previousAtom: 'single' | 'group' | 'repeat' | 'none' = 'none';

  for (let i = 0; i < pattern.length; i += 1) {
    const char = pattern[i];
    if (char === '\\') {
      const next = pattern[i + 1];
      if (next === undefined) return 'Biểu thức kết thúc bằng dấu thoát không hợp lệ.';
      if (!inClass && /[1-9k]/.test(next)) return unsafe;
      if (!inClass && (next === 'p' || next === 'P' || next === 'u') && pattern[i + 2] === '{') {
        const end = pattern.indexOf('}', i + 3);
        if (end < 0) return 'Cú pháp Unicode không hợp lệ.';
        i = end;
      } else {
        i += 1;
      }
      if (!inClass) previousAtom = 'single';
      continue;
    }
    if (inClass) {
      if (char === ']') {
        inClass = false;
        previousAtom = 'single';
      }
      continue;
    }
    if (char === '[') {
      inClass = true;
      continue;
    }
    if (char === '(') {
      groupDepth += 1;
      if (groupDepth > 12) return unsafe;
      if (pattern[i + 1] === '?') {
        if (pattern[i + 2] !== ':') return unsafe;
        i += 2;
      }
      previousAtom = 'none';
      continue;
    }
    if (char === ')') {
      groupDepth -= 1;
      if (groupDepth < 0) return 'Dấu ngoặc trong biểu thức không cân bằng.';
      previousAtom = 'group';
      continue;
    }
    if (char === '|') {
      branches += 1;
      // Nested alternation can multiply the number of backtracking paths.
      if (groupDepth !== 0 || branches > 16) return unsafe;
      variableRepeats = 0;
      fixedWidth = 0;
      previousAtom = 'none';
      continue;
    }

    const quantifier = char === '{'
      ? /^\{(\d+)(?:,(\d*))?\}/.exec(pattern.slice(i))
      : null;
    if (char === '*' || char === '+' || char === '?' || quantifier) {
      if (char === '?' && previousAtom === 'repeat') {
        previousAtom = 'none';
        continue;
      }
      if (previousAtom !== 'single') return unsafe;
      let variable = true;
      if (quantifier) {
        const lower = Number(quantifier[1]);
        const upper = quantifier[2] === undefined
          ? lower
          : quantifier[2] === '' ? Infinity : Number(quantifier[2]);
        if (lower > 1_000 || (upper !== Infinity && upper > 1_000) || upper < lower) {
          return unsafe;
        }
        variable = lower !== upper;
        fixedWidth += lower;
        if (fixedWidth > 2_000) return unsafe;
        i += quantifier[0].length - 1;
      }
      if (variable) {
        variableRepeats += 1;
        if (variableRepeats > 1) return unsafe;
      }
      previousAtom = 'repeat';
      continue;
    }
    previousAtom = char === '^' || char === '$' ? 'none' : 'single';
  }

  if (inClass || groupDepth !== 0) return 'Dấu ngoặc trong biểu thức không cân bằng.';
  return null;
}

function advanceRegexIndex(sample: string, index: number, unicode: boolean): number {
  if (!unicode || index + 1 >= sample.length) return index + 1;
  const first = sample.charCodeAt(index);
  const second = sample.charCodeAt(index + 1);
  return first >= 0xd800 && first <= 0xdbff && second >= 0xdc00 && second <= 0xdfff
    ? index + 2
    : index + 1;
}

export function testRegexTool(pattern: string, flags: string, sample: string): RegexToolResult {
  try {
    if (sample.length > MAX_SAMPLE_LENGTH) {
      return failure(`Văn bản thử không được vượt quá ${MAX_SAMPLE_LENGTH} ký tự.`);
    }
    const validationError = validateRegexSafety(pattern, flags);
    if (validationError) return failure(validationError);

    const regex = new RegExp(pattern, flags);
    const matches: RegexMatch[] = [];
    let outputLength = 0;

    while (matches.length < MAX_REGEX_MATCHES) {
      const result = regex.exec(sample);
      if (!result) break;
      const match = result[0];
      const groups = result.slice(1).map((group) => group ?? '');
      outputLength += match.length + groups.reduce((sum, group) => sum + group.length, 0);
      if (outputLength > MAX_OUTPUT_LENGTH) return outputLimitError();
      matches.push({ match, index: result.index, groups });

      if (!regex.global && !regex.sticky) break;
      if (match.length === 0) {
        if (regex.lastIndex >= sample.length) break;
        regex.lastIndex = advanceRegexIndex(sample, regex.lastIndex, regex.unicode);
      }
    }

    return { ok: true, matches };
  } catch {
    return failure('Biểu thức chính quy hoặc cờ regex không hợp lệ.');
  }
}

export function codecTool(mode: CodecMode, input: string): CodecToolResult {
  try {
    if (input.length > MAX_INPUT_LENGTH) return inputLimitError();
    let output: string;
    switch (mode) {
      case 'base64-encode':
        output = encodeBase64Utf8(input);
        break;
      case 'base64-decode':
        output = decodeBase64Utf8(input);
        break;
      case 'url-encode': {
        assertValidUnicode(input);
        const bytes = new TextEncoder().encode(input);
        let encodedLength = 0;
        for (let i = 0; i < bytes.length; i += 1) {
          const byte = bytes[i] ?? 0;
          const unreserved = (byte >= 65 && byte <= 90)
            || (byte >= 97 && byte <= 122)
            || (byte >= 48 && byte <= 57)
            || "-_.!~*'()".includes(String.fromCharCode(byte));
          encodedLength += unreserved ? 1 : 3;
          if (encodedLength > MAX_OUTPUT_LENGTH) return outputLimitError();
        }
        output = encodeURIComponent(input);
        break;
      }
      case 'url-decode':
        output = decodeURIComponent(input);
        assertValidUnicode(output);
        break;
      default:
        return failure('Chế độ chuyển đổi không được hỗ trợ.');
    }
    if (output.length > MAX_OUTPUT_LENGTH) return outputLimitError();
    return { ok: true, output };
  } catch {
    if (mode === 'base64-decode') {
      return failure('Base64 không hợp lệ hoặc nội dung không phải UTF-8 hợp lệ.');
    }
    if (mode === 'url-decode') {
      return failure('Chuỗi URL chứa mã phần trăm hoặc UTF-8 không hợp lệ.');
    }
    return failure('Không thể mã hóa chuỗi Unicode này.');
  }
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|[+-]\d{2}:\d{2})?)?$/i;

function parseIsoTimestamp(input: string): number {
  const parts = ISO_DATE_PATTERN.exec(input);
  if (!parts) return NaN;
  const year = Number(parts[1]);
  const month = Number(parts[2]);
  const day = Number(parts[3]);
  const hour = Number(parts[4] ?? '0');
  const minute = Number(parts[5] ?? '0');
  const second = Number(parts[6] ?? '0');
  const zone = parts[8];
  if (month < 1 || month > 12 || day < 1 || hour > 23 || minute > 59 || second > 59) {
    return NaN;
  }
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (day > (days[month - 1] ?? 0)) return NaN;
  if (zone && zone.toUpperCase() !== 'Z') {
    if (Number(zone.slice(1, 3)) > 23 || Number(zone.slice(4, 6)) > 59) return NaN;
  }
  return Date.parse(input.toUpperCase());
}

function formatRelativeVi(unixMs: number): string {
  const difference = unixMs - Date.now();
  const absolute = Math.abs(difference);
  const units: ReadonlyArray<readonly [number, Intl.RelativeTimeFormatUnit]> = [
    [365.2425 * 86_400_000, 'year'],
    [30.436875 * 86_400_000, 'month'],
    [7 * 86_400_000, 'week'],
    [86_400_000, 'day'],
    [3_600_000, 'hour'],
    [60_000, 'minute'],
    [1_000, 'second'],
  ];
  const formatter = new Intl.RelativeTimeFormat('vi-VN', { numeric: 'auto' });
  for (const [duration, unit] of units) {
    if (absolute >= duration) {
      return formatter.format(Math.round(difference / duration), unit);
    }
  }
  return formatter.format(0, 'second');
}

export function timestampTool(input: string): TimestampToolResult {
  try {
    if (input.length > MAX_INPUT_LENGTH) return inputLimitError();
    const source = input.trim();
    if (!source || source.length > 64) {
      return failure('Hãy nhập Unix timestamp hoặc ngày giờ ISO 8601 hợp lệ.');
    }
    let milliseconds: number;
    if (/^[+-]?\d+(?:\.\d+)?$/.test(source)) {
      const numeric = Number(source);
      if (!Number.isFinite(numeric)) return failure('Unix timestamp không hợp lệ.');
      // Values with 11 or more integer digits are interpreted as milliseconds.
      milliseconds = Math.abs(numeric) >= 10_000_000_000 ? numeric : numeric * 1_000;
    } else {
      milliseconds = parseIsoTimestamp(source);
    }

    const date = new Date(milliseconds);
    const unixMs = date.getTime();
    if (!Number.isFinite(unixMs)) {
      return failure('Ngày giờ không hợp lệ hoặc nằm ngoài phạm vi hỗ trợ.');
    }
    const unixSec = Math.floor(unixMs / 1_000);
    const iso = date.toISOString();
    const localVi = new Intl.DateTimeFormat('vi-VN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
      timeZoneName: 'short',
    }).format(date);
    const relative = formatRelativeVi(unixMs);
    return { ok: true, unixSec, unixMs, iso, localVi, relative };
  } catch {
    return failure('Không thể chuyển đổi thời gian đã nhập.');
  }
}

function linearSrgb(channel: number): number {
  const normalized = channel / 255;
  return normalized <= 0.04045
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

function luminance(red: number, green: number, blue: number): number {
  return 0.2126 * linearSrgb(red) + 0.7152 * linearSrgb(green) + 0.0722 * linearSrgb(blue);
}

function contrastRatio(first: number, second: number): number {
  const ratio = (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
  return Math.round(ratio * 100) / 100;
}

export function colorConvertTool(hexInput: string): ColorToolResult {
  try {
    if (hexInput.length > MAX_INPUT_LENGTH) return inputLimitError();
    const source = hexInput.trim();
    if (!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(source)) {
      return failure('Mã màu phải có dạng #RGB hoặc #RRGGBB.');
    }
    const digits = source.slice(1).toUpperCase();
    const expanded = digits.length === 3
      ? digits.split('').map((digit) => digit + digit).join('')
      : digits;
    const hex = `#${expanded}`;
    const red = Number.parseInt(expanded.slice(0, 2), 16);
    const green = Number.parseInt(expanded.slice(2, 4), 16);
    const blue = Number.parseInt(expanded.slice(4, 6), 16);
    const r = red / 255;
    const g = green / 255;
    const b = blue / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    const lightness = (max + min) / 2;
    let hue = 0;
    let saturation = 0;
    if (delta !== 0) {
      saturation = delta / (1 - Math.abs(2 * lightness - 1));
      if (max === r) hue = ((g - b) / delta) % 6;
      else if (max === g) hue = (b - r) / delta + 2;
      else hue = (r - g) / delta + 4;
      hue = (hue * 60 + 360) % 360;
    }
    const rgb = `rgb(${red}, ${green}, ${blue})`;
    const hsl = `hsl(${Math.round(hue) % 360}, ${Math.round(saturation * 100)}%, ${Math.round(lightness * 100)}%)`;
    const foreground = luminance(red, green, blue);
    const contrastOnWhite = contrastRatio(foreground, 1);
    // Dark reference surface: #0F172A.
    const contrastOnDark = contrastRatio(foreground, luminance(15, 23, 42));
    return { ok: true, hex, rgb, hsl, contrastOnWhite, contrastOnDark };
  } catch {
    return failure('Không thể chuyển đổi mã màu.');
  }
}

export type InlineToken =
  | { type: 'text' | 'bold' | 'italic' | 'code'; value: string }
  | { type: 'link'; label: string; href: string };

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'code'; lang: string; code: string }
  | { type: 'checklist'; lineIndex: number; checked: boolean; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'quote'; text: string };

// All textual fields are literal text, never HTML. Consumers must render text nodes.
function safeMarkdownHref(candidate: string): string | null {
  if (!candidate || candidate.length > MAX_LINK_LENGTH) return null;
  if (!/^https?:\/\//i.test(candidate)) return null;
  if (/[\s\\<>"'`]/u.test(candidate)) return null;
  for (let i = 0; i < candidate.length; i += 1) {
    const code = candidate.charCodeAt(i);
    if (code <= 31 || (code >= 127 && code <= 159)) return null;
  }
  const authority = candidate.slice(candidate.indexOf('://') + 3).split(/[/?#]/, 1)[0];
  if (!authority || authority.includes('@')) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    if (!url.hostname || url.username || url.password) return null;
    if (url.href.length > MAX_LINK_LENGTH) return null;
    return url.href;
  } catch {
    return null;
  }
}

type ParsedInlineLink = {
  end: number;
  label: string;
  href: string | null;
};

function readInlineLink(text: string, start: number): ParsedInlineLink | null {
  const limit = Math.min(text.length, start + MAX_LINK_LENGTH * 2 + 4);
  let labelEnd = start + 1;
  while (labelEnd < limit) {
    const char = text[labelEnd];
    if (char === ']') break;
    if (char === '[' || char === '\n' || char === '\r') return null;
    labelEnd += 1;
  }
  if (labelEnd >= limit || text[labelEnd + 1] !== '(') return null;

  const hrefStart = labelEnd + 2;
  let depth = 1;
  let end = hrefStart;
  while (end < limit) {
    const char = text[end];
    if (char === '\n' || char === '\r') return null;
    if (char === '(') depth += 1;
    else if (char === ')') {
      depth -= 1;
      if (depth === 0) break;
    }
    end += 1;
  }
  if (end >= limit || depth !== 0) return null;
  const label = text.slice(start + 1, labelEnd);
  const candidate = text.slice(hrefStart, end);
  return {
    end: end + 1,
    label,
    href: label.trim() ? safeMarkdownHref(candidate) : null,
  };
}

export function parseInlineMarkdown(text: string): InlineToken[] {
  if (!text) return [];
  if (text.length > MAX_MARKDOWN_LENGTH) {
    return [{ type: 'text', value: text.slice(0, MAX_MARKDOWN_LENGTH) }];
  }

  const tokens: InlineToken[] = [];
  let cursor = 0;
  let plainStart = 0;
  const flushText = (end: number): void => {
    if (end > plainStart) tokens.push({ type: 'text', value: text.slice(plainStart, end) });
  };

  while (cursor < text.length) {
    const char = text[cursor];
    if (char === '[') {
      const link = readInlineLink(text, cursor);
      if (link) {
        if (link.href !== null) {
          flushText(cursor);
          tokens.push({ type: 'link', label: link.label, href: link.href });
          plainStart = link.end;
        }
        // Consume rejected links as a single literal span, including their destination.
        cursor = link.end;
        continue;
      }
    }

    if (char === '`' || char === '*' || char === '_') {
      const doubled = char !== '`' && text[cursor + 1] === char;
      const marker = doubled ? char + char : char;
      const contentStart = cursor + marker.length;
      const close = text.indexOf(marker, contentStart);
      if (close > contentStart) {
        const value = text.slice(contentStart, close);
        if (!value.includes('\n') && !value.includes('\r') && (char === '`' || value.trim())) {
          flushText(cursor);
          const type = char === '`' ? 'code' : doubled ? 'bold' : 'italic';
          tokens.push({ type, value });
          cursor = close + marker.length;
          plainStart = cursor;
          continue;
        }
      }
      cursor += marker.length;
      continue;
    }
    cursor += 1;
  }
  flushText(text.length);
  return tokens;
}

const CHECKLIST_PATTERN = /^(\s*[-*+]\s+\[)([ xX])(\])(?:[ \t]+(.*))?$/;
const HEADING_PATTERN = /^ {0,3}(#{1,3})[ \t]+(.+)$/;
const FENCE_PATTERN = /^ {0,3}```([^`]*)$/;
const FENCE_END_PATTERN = /^ {0,3}```[ \t]*$/;
const LIST_PATTERN = /^\s*(?:[-*+]|\d{1,9}[.)])[ \t]+(.+)$/;
const QUOTE_PATTERN = /^ {0,3}>[ \t]?(.*)$/;

function isMarkdownBlockStart(line: string): boolean {
  return !line.trim()
    || FENCE_PATTERN.test(line)
    || HEADING_PATTERN.test(line)
    || CHECKLIST_PATTERN.test(line)
    || LIST_PATTERN.test(line)
    || QUOTE_PATTERN.test(line);
}

export function parseMarkdownBlocks(md: string): MarkdownBlock[] {
  if (!md) return [];
  if (md.length > MAX_MARKDOWN_LENGTH) {
    return [{ type: 'paragraph', text: md.slice(0, MAX_MARKDOWN_LENGTH) }];
  }
  const lines = md.split(/\r\n|\n|\r/);
  const blocks: MarkdownBlock[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const fence = FENCE_PATTERN.exec(line);
    if (fence) {
      const info = (fence[1] ?? '').trim();
      const lang = /^[a-zA-Z0-9_+#.-]{1,32}$/.test(info) ? info : '';
      const content: string[] = [];
      index += 1;
      while (index < lines.length && !FENCE_END_PATTERN.test(lines[index] ?? '')) {
        content.push(lines[index] ?? '');
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push({ type: 'code', lang, code: content.join('\n') });
      continue;
    }

    const heading = HEADING_PATTERN.exec(line);
    if (heading) {
      const count = (heading[1] ?? '').length;
      const level: 1 | 2 | 3 = count === 3 ? 3 : count === 2 ? 2 : 1;
      blocks.push({ type: 'heading', level, text: (heading[2] ?? '').trim() });
      index += 1;
      continue;
    }

    const checklist = CHECKLIST_PATTERN.exec(line);
    if (checklist) {
      blocks.push({
        type: 'checklist',
        lineIndex: index,
        checked: checklist[2]?.toLowerCase() === 'x',
        text: checklist[4] ?? '',
      });
      index += 1;
      continue;
    }

    if (LIST_PATTERN.test(line)) {
      const items: string[] = [];
      while (index < lines.length) {
        const current = lines[index] ?? '';
        if (CHECKLIST_PATTERN.test(current)) break;
        const item = LIST_PATTERN.exec(current);
        if (!item) break;
        items.push((item[1] ?? '').trim());
        index += 1;
      }
      blocks.push({ type: 'list', items });
      continue;
    }

    if (QUOTE_PATTERN.test(line)) {
      const quoted: string[] = [];
      while (index < lines.length) {
        const quote = QUOTE_PATTERN.exec(lines[index] ?? '');
        if (!quote) break;
        quoted.push(quote[1] ?? '');
        index += 1;
      }
      blocks.push({ type: 'quote', text: quoted.join('\n') });
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (index < lines.length && !isMarkdownBlockStart(lines[index] ?? '')) {
      paragraph.push(lines[index] ?? '');
      index += 1;
    }
    blocks.push({ type: 'paragraph', text: paragraph.join('\n') });
  }

  return blocks;
}

export function toggleChecklistLine(md: string, lineIndex: number): string {
  if (!Number.isInteger(lineIndex) || lineIndex < 0 || md.length > MAX_MARKDOWN_LENGTH) {
    return md;
  }
  // Capture separators so CRLF, LF, CR and mixed line endings survive unchanged.
  const parts = md.split(/(\r\n|\n|\r)/);
  const target = lineIndex * 2;
  if (target >= parts.length) return md;
  let inFence = false;
  for (let i = 0; i < target; i += 2) {
    const line = parts[i] ?? '';
    if (inFence) {
      if (FENCE_END_PATTERN.test(line)) inFence = false;
    } else if (FENCE_PATTERN.test(line)) {
      inFence = true;
    }
  }
  if (inFence) return md;
  const line = parts[target] ?? '';
  const checklist = CHECKLIST_PATTERN.exec(line);
  if (!checklist) return md;
  const position = (checklist[1] ?? '').length;
  const replacement = checklist[2] === ' ' ? 'x' : ' ';
  parts[target] = line.slice(0, position) + replacement + line.slice(position + 1);
  return parts.join('');
}

export type ItCheatSheet = {
  id: string;
  category: 'Git' | 'Linux' | 'SQL' | 'DSA';
  title: string;
  command: string;
  description: string;
};

export const IT_CHEAT_SHEETS: ItCheatSheet[] = [
  {
    id: 'git-worktree-add',
    category: 'Git',
    title: 'Làm việc song song với worktree',
    command: 'git worktree add -b feature/report ../project-report main',
    description: 'Tạo nhánh và thư mục làm việc riêng từ main mà không làm gián đoạn thay đổi ở thư mục hiện tại.',
  },
  {
    id: 'git-worktree-list',
    category: 'Git',
    title: 'Quản lý các worktree',
    command: 'git worktree list\ngit worktree remove ../project-report',
    description: 'Liệt kê các thư mục làm việc và gỡ worktree khi đã hoàn tất. Git mặc định từ chối gỡ nếu còn thay đổi chưa lưu.',
  },
  {
    id: 'git-rebase',
    category: 'Git',
    title: 'Cập nhật nhánh bằng rebase',
    command: 'git fetch origin\ngit rebase origin/main',
    description: 'Đặt lại các commit của nhánh hiện tại trên main mới nhất. Tránh viết lại lịch sử nhánh đang được nhiều người dùng chung.',
  },
  {
    id: 'git-rebase-conflict',
    category: 'Git',
    title: 'Xử lý xung đột rebase',
    command: 'git status\ngit add src/example.ts\ngit rebase --continue',
    description: 'Kiểm tra tệp xung đột, sửa nội dung rồi đánh dấu đã xử lý. Dùng git rebase --abort nếu muốn quay lại trạng thái trước đó.',
  },
  {
    id: 'git-stash',
    category: 'Git',
    title: 'Tạm cất thay đổi',
    command: 'git stash push -u -m "WIP: báo cáo"\ngit stash list\ngit stash apply stash@{0}',
    description: 'Lưu tạm cả tệp chưa được theo dõi. Lệnh apply khôi phục thay đổi nhưng vẫn giữ bản stash để kiểm tra.',
  },
  {
    id: 'git-log-graph',
    category: 'Git',
    title: 'Xem sơ đồ lịch sử commit',
    command: 'git log --oneline --graph --decorate --all -30',
    description: 'Hiển thị tối đa 30 commit cùng nhánh và quan hệ hợp nhất để nhanh chóng hiểu lịch sử dự án.',
  },
  {
    id: 'linux-disk',
    category: 'Linux',
    title: 'Kiểm tra dung lượng ổ đĩa',
    command: 'df -h\ndu -h --max-depth=1 . | sort -hr',
    description: 'Xem dung lượng các phân vùng và sắp xếp thư mục hiện tại theo kích thước giảm dần trên GNU/Linux.',
  },
  {
    id: 'linux-grep',
    category: 'Linux',
    title: 'Tìm thông báo lỗi trong nhật ký ứng dụng',
    command: 'grep -nF -C 2 -- "ERROR" ./logs/app.log',
    description: 'Tìm chuỗi ERROR theo nghĩa đen, kèm số dòng và hai dòng ngữ cảnh trước sau để hỗ trợ gỡ lỗi.',
  },
  {
    id: 'linux-ss',
    category: 'Linux',
    title: 'Thống kê socket cục bộ',
    command: 'ss -s',
    description: 'Xem số lượng socket theo trạng thái và giao thức trên máy hiện tại để theo dõi tình trạng tài nguyên mạng.',
  },
  {
    id: 'linux-docker-compose',
    category: 'Linux',
    title: 'Theo dõi dịch vụ Docker Compose',
    command: 'docker compose ps\ndocker compose logs --tail=100 -f app',
    description: 'Kiểm tra trạng thái dịch vụ của dự án rồi theo dõi 100 dòng nhật ký gần nhất của dịch vụ app. Nhấn Ctrl+C để dừng theo dõi.',
  },
  {
    id: 'linux-docker-stats',
    category: 'Linux',
    title: 'Kiểm tra tài nguyên container',
    command: 'docker stats --no-stream',
    description: 'Chụp nhanh mức sử dụng CPU, bộ nhớ và I/O của các container đang chạy mà không mở luồng cập nhật liên tục.',
  },
  {
    id: 'linux-tail',
    category: 'Linux',
    title: 'Theo dõi tệp nhật ký',
    command: 'tail -n 50 -F ./logs/app.log',
    description: 'Hiển thị 50 dòng cuối và tiếp tục theo dõi theo tên tệp, kể cả khi nhật ký được luân chuyển.',
  },
  {
    id: 'sql-inner-join',
    category: 'SQL',
    title: 'Ghép dữ liệu bằng INNER JOIN',
    command: 'SELECT o.id, c.name, o.total\nFROM orders AS o\nINNER JOIN customers AS c ON c.id = o.customer_id;',
    description: 'Chỉ trả về các đơn hàng có khách hàng tương ứng. Dùng bí danh để phân biệt những cột trùng tên.',
  },
  {
    id: 'sql-left-join',
    category: 'SQL',
    title: 'Tìm khách hàng chưa có đơn hàng',
    command: 'SELECT c.id, c.name\nFROM customers AS c\nLEFT JOIN orders AS o ON o.customer_id = c.id\nWHERE o.id IS NULL;',
    description: 'LEFT JOIN giữ toàn bộ khách hàng. Điều kiện IS NULL trên khóa chính của đơn hàng chọn các bản ghi chưa có đối ứng.',
  },
  {
    id: 'sql-composite-index',
    category: 'SQL',
    title: 'Tạo chỉ mục nhiều cột',
    command: 'CREATE INDEX idx_orders_customer_created\nON orders (customer_id, created_at);',
    description: 'Hỗ trợ truy vấn lọc theo khách hàng và khoảng thời gian. Kiểm tra kế hoạch thực thi vì chỉ mục cũng tăng chi phí ghi và lưu trữ.',
  },
  {
    id: 'sql-window-row-number',
    category: 'SQL',
    title: 'Đánh số trong từng nhóm',
    command: 'SELECT id, customer_id, created_at,\n  ROW_NUMBER() OVER (\n    PARTITION BY customer_id\n    ORDER BY created_at DESC, id DESC\n  ) AS rn\nFROM orders;',
    description: 'Đánh số đơn hàng từ mới đến cũ của từng khách hàng. Bọc truy vấn trong CTE và lọc rn = 1 để lấy đơn mới nhất.',
  },
  {
    id: 'sql-window-running-total',
    category: 'SQL',
    title: 'Tính tổng tích lũy',
    command: 'SELECT id, total,\n  SUM(total) OVER (\n    ORDER BY created_at, id\n    ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW\n  ) AS running_total\nFROM orders;',
    description: 'Tính tổng từ bản ghi đầu đến bản ghi hiện tại mà không gộp mất từng dòng dữ liệu.',
  },
  {
    id: 'sql-group-having',
    category: 'SQL',
    title: 'Lọc kết quả sau khi nhóm',
    command: 'SELECT customer_id, COUNT(*) AS order_count\nFROM orders\nGROUP BY customer_id\nHAVING COUNT(*) >= 5;',
    description: 'WHERE lọc từng dòng trước khi nhóm, còn HAVING lọc kết quả tổng hợp. Ví dụ này lấy khách hàng có ít nhất năm đơn hàng.',
  },
  {
    id: 'dsa-complexity',
    category: 'DSA',
    title: 'So sánh độ phức tạp Big O',
    command: 'O(1) < O(log n) < O(n) < O(n log n) < O(n²) < O(2ⁿ)',
    description: 'Thứ tự tốc độ tăng trưởng khi n đủ lớn. Phân tích riêng thời gian và bộ nhớ; Big O không phản ánh đầy đủ chi phí hằng số.',
  },
  {
    id: 'dsa-binary-search',
    category: 'DSA',
    title: 'Tìm kiếm nhị phân: lower bound',
    command: 'let lo = 0, hi = a.length;\nwhile (lo < hi) {\n  const mid = lo + Math.floor((hi - lo) / 2);\n  if (a[mid] < target) lo = mid + 1;\n  else hi = mid;\n}\nreturn lo;',
    description: 'Trên mảng tăng dần, tìm vị trí đầu tiên có giá trị lớn hơn hoặc bằng target. Thời gian O(log n), bộ nhớ phụ O(1).',
  },
  {
    id: 'dsa-two-pointers',
    category: 'DSA',
    title: 'Hai con trỏ tìm tổng',
    command: 'let left = 0, right = a.length - 1;\nwhile (left < right) {\n  const sum = a[left] + a[right];\n  if (sum === target) return [left, right];\n  if (sum < target) left++;\n  else right--;\n}\nreturn null;',
    description: 'Dùng hai đầu của mảng đã sắp xếp để tìm cặp có tổng cho trước. Mỗi con trỏ chỉ đi một chiều nên thời gian là O(n).',
  },
  {
    id: 'dsa-sliding-window',
    category: 'DSA',
    title: 'Cửa sổ trượt kích thước cố định',
    command: 'let sum = 0, best = -Infinity;\nfor (let i = 0; i < a.length; i++) {\n  sum += a[i];\n  if (i >= k) sum -= a[i - k];\n  if (i >= k - 1) best = Math.max(best, sum);\n}\nreturn best;',
    description: 'Tìm tổng lớn nhất của k phần tử liên tiếp với 1 ≤ k ≤ n. Cập nhật tổng bằng phần tử vào và ra, giảm từ O(nk) xuống O(n).',
  },
  {
    id: 'dsa-prefix-sum',
    category: 'DSA',
    title: 'Tổng tiền tố',
    command: 'const prefix = [0];\nfor (let i = 0; i < a.length; i++) {\n  prefix.push(prefix[i] + a[i]);\n}\nconst rangeSum = prefix[right + 1] - prefix[left];',
    description: 'Tiền xử lý O(n) thời gian và bộ nhớ để trả lời mỗi truy vấn tổng đoạn đóng [left, right] trong O(1).',
  },
  {
    id: 'dsa-bfs',
    category: 'DSA',
    title: 'Duyệt đồ thị theo chiều rộng',
    command: 'const queue = [start];\nconst seen = new Set([start]);\nfor (let head = 0; head < queue.length; head++) {\n  const node = queue[head];\n  for (const next of graph[node]) {\n    if (seen.has(next)) continue;\n    seen.add(next);\n    queue.push(next);\n  }\n}',
    description: 'BFS duyệt từng lớp và có thể tìm đường đi ít cạnh nhất trên đồ thị không trọng số. Với danh sách kề, thời gian là O(V + E).',
  },
];
