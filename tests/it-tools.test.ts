import { describe, expect, it } from 'vitest';
import {
  codecTool,
  colorConvertTool,
  decodeJwtTool,
  formatJsonTool,
  parseInlineMarkdown,
  parseMarkdownBlocks,
  testRegexTool,
  timestampTool,
  toggleChecklistLine,
} from '../src/lib/it-tools';
import type { CodecMode } from '../src/lib/it-tools';

function base64UrlJson(value: unknown): string {
  const json = JSON.stringify(value);
  const bytes = new TextEncoder().encode(json);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function makeJwt(payload: unknown, header: unknown = { alg: 'HS256', typ: 'JWT' }): string {
  return `${base64UrlJson(header)}.${base64UrlJson(payload)}.c2ln`;
}

describe('formatJsonTool', () => {
  it('pretty-prints and minifies nested JSON using the default indentation', () => {
    const input = ' { "name" : "Pixel HQ", "items": [1,true,null] } ';
    const result = formatJsonTool(input);
    const expected = { name: 'Pixel HQ', items: [1, true, null] };

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.formatted).toBe(JSON.stringify(expected, null, 2));
    expect(result.minified).toBe('{"name":"Pixel HQ","items":[1,true,null]}');
    expect(JSON.parse(result.formatted)).toEqual(expected);
    expect(JSON.parse(result.minified)).toEqual(expected);
    expect(result.stats).toContain('Đối tượng: 2 khóa');
    expect(result.stats).toContain(`${result.formatted.split('\n').length} dòng`);
  });

  it('reports Unicode character counts separately from UTF-8 byte counts', () => {
    const result = formatJsonTool('["Việt Nam","界"]');
    if (!result.ok) throw new Error(result.error);
    const bytes = new TextEncoder().encode(result.minified).byteLength;

    expect(bytes).toBeGreaterThan(result.minified.length);
    expect(result.stats).toContain('Mảng: 2 phần tử');
    expect(result.stats).toContain(`${result.minified.length} ký tự`);
    expect(result.stats).toContain(`${bytes} byte UTF-8`);
  });

  it.each([0, 1, 4, 10])('supports indentation of %s spaces', (indent) => {
    const value = { nested: { count: 3 } };
    const result = formatJsonTool(JSON.stringify(value), indent);
    if (!result.ok) throw new Error(result.error);
    expect(result.formatted).toBe(JSON.stringify(value, null, indent));
    expect(result.minified).toBe(JSON.stringify(value));
  });

  it.each(['null', 'true', 'false', '0', '42', '"hello"', '[]', '{}'])('accepts JSON value %s', (input) => {
    const result = formatJsonTool(input);
    if (!result.ok) throw new Error(result.error);
    expect(result.minified).toBe(input);
    expect(JSON.parse(result.formatted)).toEqual(JSON.parse(input));
  });

  it.each(['', '   ', '{', '[1,]', '{"a":}', '{"a":1,}', 'undefined', 'NaN', '1e999'])('rejects invalid JSON or unsupported number: %s', (input) => {
    expect(formatJsonTool(input)).toEqual({ ok: false, error: expect.any(String) });
  });

  it.each([-1, 11, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid indentation %s', (indent) => {
    expect(formatJsonTool('{}', indent)).toEqual({ ok: false, error: expect.any(String) });
  });

  it('ignores delimiters and escaped quotes inside JSON strings', () => {
    const value = { literal: '['.repeat(100) + '"quoted"' + '}'.repeat(100) };
    const result = formatJsonTool(JSON.stringify(value));
    if (!result.ok) throw new Error(result.error);
    expect(JSON.parse(result.formatted)).toEqual(value);
  });

  it('accepts 64 nesting levels and rejects the 65th', () => {
    const nested = (depth: number) => '['.repeat(depth) + '0' + ']'.repeat(depth);
    expect(formatJsonTool(nested(64)).ok).toBe(true);
    expect(formatJsonTool(nested(65))).toEqual({
      ok: false,
      error: expect.stringContaining('64'),
    });
  });

  it('enforces the input and pretty-print output limits', () => {
    expect(formatJsonTool(' '.repeat(99_998) + '{}').ok).toBe(true);
    expect(formatJsonTool(' '.repeat(99_999) + '{}')).toEqual({
      ok: false,
      error: expect.stringContaining('100000'),
    });

    const largeArray = JSON.stringify(Array.from({ length: 40_000 }, () => 1));
    expect(largeArray.length).toBeLessThan(100_000);
    expect(formatJsonTool(largeArray, 10)).toEqual({
      ok: false,
      error: expect.stringContaining('500000'),
    });
  });
});

describe('decodeJwtTool', () => {
  it('decodes a base64url header and UTF-8 payload without claiming signature verification', () => {
    const header = { alg: 'HS256', typ: 'JWT' };
    const payload = { sub: 'student-1', name: 'Nguyễn Minh', roles: ['student'] };
    const result = decodeJwtTool(`  ${makeJwt(payload, header)}  `);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.error);
    expect(result.header).toEqual(header);
    expect(result.payload).toEqual(payload);
    expect(result.expLabel).toBe('Không có trường exp.');
    expect(result.warning).toContain('signature is NOT verified');
  });

  it('labels a past exp value as expired', () => {
    const result = decodeJwtTool(makeJwt({ exp: 0 }));
    if (!result.ok) throw new Error(result.error);
    expect(result.expLabel).toBe('Đã hết hạn theo exp: 1970-01-01T00:00:00.000Z');
  });

  it('labels a future exp value as unexpired', () => {
    const exp = Math.floor(Date.now() / 1000) + 86_400;
    const result = decodeJwtTool(makeJwt({ exp }));
    if (!result.ok) throw new Error(result.error);
    expect(result.expLabel).toBe(`Chưa hết hạn theo exp: ${new Date(exp * 1000).toISOString()}`);
  });

  it.each(['123', null, false])('reports invalid exp type %s without losing the decoded payload', (exp) => {
    const result = decodeJwtTool(makeJwt({ exp }));
    if (!result.ok) throw new Error(result.error);
    expect(result.payload).toEqual({ exp });
    expect(result.expLabel).toBe('Trường exp không hợp lệ.');
  });

  it('reports expiration values outside the supported date range', () => {
    const result = decodeJwtTool(makeJwt({ exp: 1e20 }));
    if (!result.ok) throw new Error(result.error);
    expect(result.expLabel).toBe('Trường exp nằm ngoài phạm vi ngày hỗ trợ.');
  });

  it.each([
    '',
    'not-a-token',
    'a.b',
    'a.b.c.d',
    '..',
    '!.e30.c2ln',
    'e30.!.c2ln',
    'e30.e30.invalid!',
    'e30=.e30.c2ln',
    'e30.bm90LWpzb24.c2ln',
    'e30._w.c2ln',
  ])('rejects malformed JWT %s', (token) => {
    expect(decodeJwtTool(token)).toEqual({ ok: false, error: expect.any(String) });
  });

  it('requires both header and payload to decode to JSON objects', () => {
    expect(decodeJwtTool(makeJwt([])).ok).toBe(false);
    expect(decodeJwtTool(makeJwt(null)).ok).toBe(false);
    expect(decodeJwtTool(makeJwt('payload')).ok).toBe(false);
    expect(decodeJwtTool(makeJwt({}, [] )).ok).toBe(false);
    expect(decodeJwtTool(makeJwt({}, 42)).ok).toBe(false);
  });

  it('rejects oversized tokens before decoding', () => {
    expect(decodeJwtTool('a'.repeat(100_001))).toEqual({
      ok: false,
      error: expect.stringContaining('100000'),
    });
  });
});

describe('testRegexTool', () => {
  it('returns global matches, capture groups and original string offsets', () => {
    const result = testRegexTool('(id)-(\\d+)', 'gi', 'ID-12 id-345');
    expect(result).toEqual({
      ok: true,
      matches: [
        { match: 'ID-12', index: 0, groups: ['ID', '12'] },
        { match: 'id-345', index: 6, groups: ['id', '345'] },
      ],
    });
  });

  it('returns only the first match without global or sticky flags', () => {
    expect(testRegexTool('cat', 'i', 'A CAT and cat')).toEqual({
      ok: true,
      matches: [{ match: 'CAT', index: 2, groups: [] }],
    });
  });

  it('returns a successful empty match list when nothing matches', () => {
    expect(testRegexTool('z+', 'g', 'abc')).toEqual({ ok: true, matches: [] });
  });

  it('supports sticky matching until the first gap', () => {
    expect(testRegexTool('a', 'y', 'aa ba')).toEqual({
      ok: true,
      matches: [
        { match: 'a', index: 0, groups: [] },
        { match: 'a', index: 1, groups: [] },
      ],
    });
  });

  it('advances zero-width global matches without looping forever', () => {
    expect(testRegexTool('', 'g', 'ab')).toEqual({
      ok: true,
      matches: [
        { match: '', index: 0, groups: [] },
        { match: '', index: 1, groups: [] },
        { match: '', index: 2, groups: [] },
      ],
    });
  });

  it('advances zero-width Unicode matches by entire code points', () => {
    const sample = 'A\u{1D11E}B';
    const result = testRegexTool('', 'gu', sample);
    if (!result.ok) throw new Error(result.error);
    expect(result.matches.map((match) => match.index)).toEqual([0, 1, 3, 4]);
  });

  it('caps global results at 100 matches', () => {
    const result = testRegexTool('a', 'g', 'a'.repeat(500));
    if (!result.ok) throw new Error(result.error);
    expect(result.matches).toHaveLength(100);
    expect(result.matches[0]).toEqual({ match: 'a', index: 0, groups: [] });
    expect(result.matches[99]).toEqual({ match: 'a', index: 99, groups: [] });
  });

  it('caps zero-width matches at 100 results too', () => {
    const result = testRegexTool('', 'g', 'x'.repeat(200));
    if (!result.ok) throw new Error(result.error);
    expect(result.matches).toHaveLength(100);
    expect(result.matches[99]?.index).toBe(99);
  });

  it('accepts the exact pattern and sample length limits', () => {
    const pattern = 'a'.repeat(200);
    const sample = 'a'.repeat(10_000);
    const result = testRegexTool(pattern, '', sample);
    expect(result).toEqual({
      ok: true,
      matches: [{ match: pattern, index: 0, groups: [] }],
    });
  });

  it('rejects patterns longer than 200 characters', () => {
    expect(testRegexTool('a'.repeat(201), 'g', 'a')).toEqual({
      ok: false,
      error: expect.stringContaining('200'),
    });
  });

  it('rejects samples longer than 10,000 characters', () => {
    expect(testRegexTool('a', 'g', 'a'.repeat(10_001))).toEqual({
      ok: false,
      error: expect.stringContaining('10000'),
    });
  });

  it.each([
    '(a+)+$',
    '(a*)*',
    '(ab)+',
    '(a|aa)+$',
    'a+b+',
    '.*a.*',
    '(a)\\1',
    '(?=abc)',
    '(?!abc)',
    '(?<=a)b',
    'a{1001}',
    'a{1,1001}',
    '('.repeat(13) + 'a' + ')'.repeat(13),
    Array.from({ length: 17 }, () => 'a').join('|'),
  ])('rejects unsafe regex grammar before execution: %s', (pattern) => {
    // Keep the sample short even if the safety validator regresses.
    expect(testRegexTool(pattern, 'g', 'aaa!')).toEqual({
      ok: false,
      error: expect.stringContaining('an toàn'),
    });
  });

  it.each(['gg', 'ii', 'x', 'v', 'gimz'])('rejects repeated or unsupported flags: %s', (flags) => {
    expect(testRegexTool('a', flags, 'abc')).toEqual({
      ok: false,
      error: expect.any(String),
    });
  });

  it.each(['[', '(', ')', '[z-a]', '\\', '*a'])('rejects malformed pattern %s', (pattern) => {
    expect(testRegexTool(pattern, 'g', 'abc').ok).toBe(false);
  });

  it('allows safe alternation, fixed repetition and escaped metacharacters', () => {
    expect(testRegexTool('a{2}|b{2}', 'g', 'aa bb')).toEqual({
      ok: true,
      matches: [
        { match: 'aa', index: 0, groups: [] },
        { match: 'bb', index: 3, groups: [] },
      ],
    });
    expect(testRegexTool('\\+', 'g', 'a+b')).toEqual({
      ok: true,
      matches: [{ match: '+', index: 1, groups: [] }],
    });
  });
});

describe('codecTool', () => {
  const pairs: Array<{ encode: CodecMode; decode: CodecMode }> = [
    { encode: 'base64-encode', decode: 'base64-decode' },
    { encode: 'url-encode', decode: 'url-decode' },
  ];

  it.each(pairs)('round-trips UTF-8 text with $encode and $decode', ({ encode, decode }) => {
    const input = 'Xin chào Việt Nam! 日本語 + / ? & = % \u{1D11E}\nDòng thứ hai';
    const encoded = codecTool(encode, input);
    if (!encoded.ok) throw new Error(encoded.error);

    expect(encoded.output).not.toBe(input);
    expect(codecTool(decode, encoded.output)).toEqual({ ok: true, output: input });
  });

  it.each(pairs)('preserves empty input with $encode and $decode', ({ encode, decode }) => {
    expect(codecTool(encode, '')).toEqual({ ok: true, output: '' });
    expect(codecTool(decode, '')).toEqual({ ok: true, output: '' });
  });

  it('matches known Base64 encoding and accepts whitespace or omitted padding', () => {
    expect(codecTool('base64-encode', 'hello')).toEqual({ ok: true, output: 'aGVsbG8=' });
    expect(codecTool('base64-decode', 'aGVsbG8=')).toEqual({ ok: true, output: 'hello' });
    expect(codecTool('base64-decode', 'aGVsbG8')).toEqual({ ok: true, output: 'hello' });
    expect(codecTool('base64-decode', ' aGVs\nbG8=\t')).toEqual({ ok: true, output: 'hello' });
  });

  it('preserves a leading Unicode BOM during Base64 round-trip', () => {
    const input = '\uFEFFTiếng Việt';
    const encoded = codecTool('base64-encode', input);
    if (!encoded.ok) throw new Error(encoded.error);
    expect(codecTool('base64-decode', encoded.output)).toEqual({ ok: true, output: input });
  });

  it('round-trips UTF-8 data larger than the internal encoding chunk size', () => {
    const input = 'Việt Nam '.repeat(2_000);
    const encoded = codecTool('base64-encode', input);
    if (!encoded.ok) throw new Error(encoded.error);
    expect(codecTool('base64-decode', encoded.output)).toEqual({ ok: true, output: input });
  });

  it('encodes reserved URL characters and preserves literal plus signs when decoding', () => {
    expect(codecTool('url-encode', 'a b+c/d?x=1&y=2')).toEqual({
      ok: true,
      output: 'a%20b%2Bc%2Fd%3Fx%3D1%26y%3D2',
    });
    expect(codecTool('url-decode', 'a+b%20c')).toEqual({ ok: true, output: 'a+b c' });
  });

  it.each(['!', 'A', 'YQ=', 'YQ===', 'Y=Q=', 'YR==', '/w=='])('rejects malformed, noncanonical or non-UTF-8 Base64: %s', (input) => {
    expect(codecTool('base64-decode', input)).toEqual({
      ok: false,
      error: expect.stringContaining('Base64'),
    });
  });

  it.each(['%', '%2', '%ZZ', '%FF', '%E0%A4%A', '%C0%AF'])('rejects invalid URL encoding: %s', (input) => {
    expect(codecTool('url-decode', input)).toEqual({
      ok: false,
      error: expect.stringContaining('URL'),
    });
  });

  it.each(['\uD800', '\uDC00', 'a\uD800b'])('rejects isolated Unicode surrogates', (input) => {
    expect(codecTool('base64-encode', input).ok).toBe(false);
    expect(codecTool('url-encode', input).ok).toBe(false);
  });

  it('enforces both input and expanded output limits', () => {
    expect(codecTool('base64-encode', 'a'.repeat(100_001))).toEqual({
      ok: false,
      error: expect.stringContaining('100000'),
    });
    expect(codecTool('url-encode', '界'.repeat(60_000))).toEqual({
      ok: false,
      error: expect.stringContaining('500000'),
    });
  });
});

describe('timestampTool', () => {
  it.each([
    { input: '0', unixSec: 0, unixMs: 0, iso: '1970-01-01T00:00:00.000Z' },
    { input: '1', unixSec: 1, unixMs: 1000, iso: '1970-01-01T00:00:01.000Z' },
    { input: '-1', unixSec: -1, unixMs: -1000, iso: '1969-12-31T23:59:59.000Z' },
    { input: '1.5', unixSec: 1, unixMs: 1500, iso: '1970-01-01T00:00:01.500Z' },
    { input: '-0.5', unixSec: -1, unixMs: -500, iso: '1969-12-31T23:59:59.500Z' },
    { input: '1700000000', unixSec: 1700000000, unixMs: 1700000000000, iso: '2023-11-14T22:13:20.000Z' },
    { input: '1700000000123', unixSec: 1700000000, unixMs: 1700000000123, iso: '2023-11-14T22:13:20.123Z' },
    { input: '2023-11-14T22:13:20Z', unixSec: 1700000000, unixMs: 1700000000000, iso: '2023-11-14T22:13:20.000Z' },
    { input: '2023-11-15T05:13:20+07:00', unixSec: 1700000000, unixMs: 1700000000000, iso: '2023-11-14T22:13:20.000Z' },
  ])('converts $input to Unix seconds, milliseconds and UTC ISO', ({ input, unixSec, unixMs, iso }) => {
    const result = timestampTool(input);
    if (!result.ok) throw new Error(result.error);
    expect(result.unixSec).toBe(unixSec);
    expect(result.unixMs).toBe(unixMs);
    expect(result.iso).toBe(iso);
    expect(result.localVi.trim().length).toBeGreaterThan(0);
    expect(result.relative.trim().length).toBeGreaterThan(0);
  });

  it('distinguishes seconds and milliseconds at the numeric threshold', () => {
    expect(timestampTool('9999999999')).toMatchObject({ ok: true, unixMs: 9_999_999_999_000 });
    expect(timestampTool('10000000000')).toMatchObject({ ok: true, unixMs: 10_000_000_000 });
    expect(timestampTool('-10000000000')).toMatchObject({ ok: true, unixMs: -10_000_000_000 });
  });

  it('accepts valid leap days and trims surrounding whitespace', () => {
    expect(timestampTool('  2024-02-29  ')).toMatchObject({
      ok: true,
      iso: '2024-02-29T00:00:00.000Z',
    });
    expect(timestampTool('2000-02-29').ok).toBe(true);
  });

  it.each([
    '',
    '   ',
    'invalid',
    'NaN',
    'Infinity',
    '2023-02-29',
    '1900-02-29',
    '2024-02-30',
    '2024-04-31',
    '2024-00-01',
    '2024-13-01',
    '2024-01-00',
    '2024-01-01T24:00:00Z',
    '2024-01-01T12:60:00Z',
    '2024-01-01T12:00:60Z',
    '2024-01-01T12:00:00+24:00',
    '2024-01-01T12:00:00+07:60',
    '99999999999999999999',
    '1'.repeat(65),
  ])('rejects invalid or out-of-range timestamp %s', (input) => {
    expect(timestampTool(input)).toEqual({ ok: false, error: expect.any(String) });
  });
});

describe('colorConvertTool', () => {
  it.each([
    { input: '#f00', hex: '#FF0000', rgb: 'rgb(255, 0, 0)', hsl: 'hsl(0, 100%, 50%)' },
    { input: '#0F0', hex: '#00FF00', rgb: 'rgb(0, 255, 0)', hsl: 'hsl(120, 100%, 50%)' },
    { input: '#00f', hex: '#0000FF', rgb: 'rgb(0, 0, 255)', hsl: 'hsl(240, 100%, 50%)' },
    { input: '#ff00ff', hex: '#FF00FF', rgb: 'rgb(255, 0, 255)', hsl: 'hsl(300, 100%, 50%)' },
    { input: '#0ff', hex: '#00FFFF', rgb: 'rgb(0, 255, 255)', hsl: 'hsl(180, 100%, 50%)' },
    { input: '#ff0', hex: '#FFFF00', rgb: 'rgb(255, 255, 0)', hsl: 'hsl(60, 100%, 50%)' },
    { input: '#000', hex: '#000000', rgb: 'rgb(0, 0, 0)', hsl: 'hsl(0, 0%, 0%)' },
    { input: '#fff', hex: '#FFFFFF', rgb: 'rgb(255, 255, 255)', hsl: 'hsl(0, 0%, 100%)' },
    { input: '#808080', hex: '#808080', rgb: 'rgb(128, 128, 128)', hsl: 'hsl(0, 0%, 50%)' },
    { input: '  #abc  ', hex: '#AABBCC', rgb: 'rgb(170, 187, 204)', hsl: 'hsl(210, 25%, 73%)' },
  ])('converts $input to normalized HEX, RGB and HSL', ({ input, hex, rgb, hsl }) => {
    const result = colorConvertTool(input);
    if (!result.ok) throw new Error(result.error);
    expect(result.hex).toBe(hex);
    expect(result.rgb).toBe(rgb);
    expect(result.hsl).toBe(hsl);
    expect(result.contrastOnWhite).toBeGreaterThanOrEqual(1);
    expect(result.contrastOnWhite).toBeLessThanOrEqual(21);
    expect(result.contrastOnDark).toBeGreaterThanOrEqual(1);
    expect(result.contrastOnDark).toBeLessThanOrEqual(21);
  });

  it('computes WCAG contrast ratios against white and the dark reference surface', () => {
    expect(colorConvertTool('#000')).toMatchObject({ ok: true, contrastOnWhite: 21 });
    expect(colorConvertTool('#fff')).toMatchObject({ ok: true, contrastOnWhite: 1 });
    expect(colorConvertTool('#0F172A')).toMatchObject({ ok: true, contrastOnDark: 1 });
    expect(colorConvertTool('#FF0000')).toMatchObject({ ok: true, contrastOnWhite: 4 });
  });

  it.each(['', 'fff', 'red', '#12', '#1234', '#12345', '#12345678', '#GGG', '#12 3456', 'rgb(1,2,3)'])('rejects unsupported color %s', (input) => {
    expect(colorConvertTool(input)).toEqual({ ok: false, error: expect.any(String) });
  });
});

describe('parseMarkdownBlocks', () => {
  it('builds a typed Markdown AST with headings, paragraphs, lists, checklists, quotes and code', () => {
    const markdown = [
      '# Study notes',
      '',
      'First paragraph',
      'continued here.',
      '',
      '## Topics',
      '- TCP',
      '- UDP',
      '- [ ] Review sockets',
      '- [X] Finish lab',
      '',
      '> First quote',
      '> Second quote',
      '',
      '### Example',
      '```typescript',
      'const value = 42;',
      '- [ ] not a checklist',
      '```',
    ].join('\n');

    expect(parseMarkdownBlocks(markdown)).toEqual([
      { type: 'heading', level: 1, text: 'Study notes' },
      { type: 'paragraph', text: 'First paragraph\ncontinued here.' },
      { type: 'heading', level: 2, text: 'Topics' },
      { type: 'list', items: ['TCP', 'UDP'] },
      { type: 'checklist', lineIndex: 8, checked: false, text: 'Review sockets' },
      { type: 'checklist', lineIndex: 9, checked: true, text: 'Finish lab' },
      { type: 'quote', text: 'First quote\nSecond quote' },
      { type: 'heading', level: 3, text: 'Example' },
      { type: 'code', lang: 'typescript', code: 'const value = 42;\n- [ ] not a checklist' },
    ]);
  });

  it('recognizes ordered lists and separates adjacent checklist entries', () => {
    expect(parseMarkdownBlocks('1. First\n2) Second\n+ [x] Done\n* [ ] Next')).toEqual([
      { type: 'list', items: ['First', 'Second'] },
      { type: 'checklist', lineIndex: 2, checked: true, text: 'Done' },
      { type: 'checklist', lineIndex: 3, checked: false, text: 'Next' },
    ]);
  });

  it('normalizes mixed line endings while retaining original checklist line indices', () => {
    expect(parseMarkdownBlocks('# Title\r\n\r\n- [ ] A\r- [x] B\n')).toEqual([
      { type: 'heading', level: 1, text: 'Title' },
      { type: 'checklist', lineIndex: 2, checked: false, text: 'A' },
      { type: 'checklist', lineIndex: 3, checked: true, text: 'B' },
    ]);
  });

  it('treats an unclosed code fence as code until the end of the document', () => {
    expect(parseMarkdownBlocks('```js\n# literal\n- [ ] literal')).toEqual([
      { type: 'code', lang: 'js', code: '# literal\n- [ ] literal' },
    ]);
  });

  it('returns no blocks for empty or whitespace-only documents', () => {
    expect(parseMarkdownBlocks('')).toEqual([]);
    expect(parseMarkdownBlocks(' \n\t\r\n')).toEqual([]);
  });

  it.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<svg onload=alert(1)>',
    '<iframe src="javascript:alert(1)"></iframe>',
  ])('preserves raw HTML only as literal paragraph text: %s', (html) => {
    expect(parseMarkdownBlocks(html)).toEqual([{ type: 'paragraph', text: html }]);
  });

  it('never promotes HTML injection in headings, quotes, lists or checklists to HTML nodes', () => {
    const script = '<script>alert(1)</script>';
    const image = '<img src=x onerror=alert(1)>';
    const markdown = [`# ${script}`, `> ${image}`, `- ${script}`, `- [ ] ${image}`].join('\n');

    expect(parseMarkdownBlocks(markdown)).toEqual([
      { type: 'heading', level: 1, text: script },
      { type: 'quote', text: image },
      { type: 'list', items: [script] },
      { type: 'checklist', lineIndex: 3, checked: false, text: image },
    ]);
  });

  it('rejects unsafe fence language metadata while preserving code as literal text', () => {
    const html = '<img src=x onerror=alert(1)>';
    const markdown = ['```js" onmouseover="alert(1)', html, '```'].join('\n');
    expect(parseMarkdownBlocks(markdown)).toEqual([{ type: 'code', lang: '', code: html }]);
  });

  it('falls back to a bounded literal paragraph for oversized Markdown', () => {
    const markdown = '# Heading\n' + 'a'.repeat(200_001);
    expect(parseMarkdownBlocks(markdown)).toEqual([
      { type: 'paragraph', text: markdown.slice(0, 200_000) },
    ]);
  });
});

describe('parseInlineMarkdown', () => {
  it('parses bold, italic, code and safe links into exact token types', () => {
    const text = 'Read **bold** and *italic* with `code` at [Docs](https://example.com/docs).';
    expect(parseInlineMarkdown(text)).toEqual([
      { type: 'text', value: 'Read ' },
      { type: 'bold', value: 'bold' },
      { type: 'text', value: ' and ' },
      { type: 'italic', value: 'italic' },
      { type: 'text', value: ' with ' },
      { type: 'code', value: 'code' },
      { type: 'text', value: ' at ' },
      { type: 'link', label: 'Docs', href: 'https://example.com/docs' },
      { type: 'text', value: '.' },
    ]);
  });

  it('supports underscore emphasis and keeps inline code contents literal', () => {
    expect(parseInlineMarkdown('__bold__ _italic_ `**not bold**`')).toEqual([
      { type: 'bold', value: 'bold' },
      { type: 'text', value: ' ' },
      { type: 'italic', value: 'italic' },
      { type: 'text', value: ' ' },
      { type: 'code', value: '**not bold**' },
    ]);
  });

  it('accepts HTTP and HTTPS links and normalizes their URLs', () => {
    expect(parseInlineMarkdown('[A](HTTP://EXAMPLE.COM) [B](https://example.com/a(b)c?q=1#top)')).toEqual([
      { type: 'link', label: 'A', href: 'http://example.com/' },
      { type: 'text', value: ' ' },
      { type: 'link', label: 'B', href: 'https://example.com/a(b)c?q=1#top' },
    ]);
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'vbscript:msgbox(1)',
    'file:///etc/example',
    'ftp://example.com/file',
    'mailto:user@example.com',
    '//example.com/path',
    '/relative/path',
    'https://user:pass@example.com',
    'https://trusted.example@other.example',
    'https://example.com/a b',
    'https://example.com/"onclick="alert(1)',
    'https://example.com/<script>',
    'https://example.com/\\unsafe',
    'https://example.com/\u0000control',
    'https://',
  ])('rejects unsafe link destination as literal text: %s', (destination) => {
    const text = `[Open](${destination})`;
    const tokens = parseInlineMarkdown(text);
    expect(tokens).toEqual([{ type: 'text', value: text }]);
    expect(tokens.some((token) => token.type === 'link')).toBe(false);
  });

  it('rejects empty labels and overlong href values', () => {
    const emptyLabel = '[](https://example.com)';
    const oversized = `[Docs](https://example.com/${'a'.repeat(2048)})`;
    expect(parseInlineMarkdown(emptyLabel)).toEqual([{ type: 'text', value: emptyLabel }]);
    expect(parseInlineMarkdown(oversized)).toEqual([{ type: 'text', value: oversized }]);
  });

  it('consumes a rejected destination as one literal span without parsing embedded formatting', () => {
    const text = '[Unsafe](javascript:alert(**danger**))';
    expect(parseInlineMarkdown(text)).toEqual([{ type: 'text', value: text }]);
  });

  it('preserves safe links surrounding a rejected javascript link', () => {
    const text = '[Safe](https://example.com) [Bad](javascript:alert(1)) [More](http://example.org)';
    expect(parseInlineMarkdown(text)).toEqual([
      { type: 'link', label: 'Safe', href: 'https://example.com/' },
      { type: 'text', value: ' [Bad](javascript:alert(1)) ' },
      { type: 'link', label: 'More', href: 'http://example.org/' },
    ]);
  });

  it.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<img src="missing" onerror="alert(1)">',
    '<svg onload=alert(1)>',
    '<a href="javascript:alert(1)">Click</a>',
  ])('keeps HTML injection as literal inline text: %s', (html) => {
    expect(parseInlineMarkdown(html)).toEqual([{ type: 'text', value: html }]);
  });

  it('keeps HTML-like content inside formatting and code as text values', () => {
    const script = '<script>alert(1)</script>';
    const image = '<img src=x onerror=alert(1)>';
    expect(parseInlineMarkdown(`**${script}**`)).toEqual([{ type: 'bold', value: script }]);
    expect(parseInlineMarkdown('`' + image + '`')).toEqual([{ type: 'code', value: image }]);
  });

  it('handles an empty string and unmatched Markdown markers literally', () => {
    expect(parseInlineMarkdown('')).toEqual([]);
    expect(parseInlineMarkdown('unfinished **bold')).toEqual([
      { type: 'text', value: 'unfinished **bold' },
    ]);
    expect(parseInlineMarkdown('[unfinished](https://example.com')).toEqual([
      { type: 'text', value: '[unfinished](https://example.com' },
    ]);
  });

  it('disables tokenization and truncates oversized inline input', () => {
    const input = '[Safe](https://example.com)' + 'x'.repeat(200_001);
    expect(parseInlineMarkdown(input)).toEqual([
      { type: 'text', value: input.slice(0, 200_000) },
    ]);
  });
});

describe('Markdown AST safety across block and inline parsing', () => {
  it('does not create executable HTML or unsafe link tokens from a mixed document', () => {
    const script = '<script>alert(1)</script>';
    const image = '<img src=x onerror=alert(1)>';
    const unsafeLink = '[Click](javascript:alert(1))';
    const markdown = [script, '', image, '', unsafeLink, '', '[Docs](https://example.com)'].join('\n');
    const blocks = parseMarkdownBlocks(markdown);

    expect(blocks).toEqual([
      { type: 'paragraph', text: script },
      { type: 'paragraph', text: image },
      { type: 'paragraph', text: unsafeLink },
      { type: 'paragraph', text: '[Docs](https://example.com)' },
    ]);

    const tokens = blocks.flatMap((block) =>
      block.type === 'paragraph' ? parseInlineMarkdown(block.text) : [],
    );
    expect(tokens).toEqual([
      { type: 'text', value: script },
      { type: 'text', value: image },
      { type: 'text', value: unsafeLink },
      { type: 'link', label: 'Docs', href: 'https://example.com/' },
    ]);
    expect(tokens.filter((token) => token.type === 'link')).toHaveLength(1);
  });
});

describe('toggleChecklistLine', () => {
  it('checks and unchecks exactly the requested zero-based line', () => {
    const original = '# Tasks\n\n- [ ] First\n- [x] Second\n- [ ] Third';
    const checked = toggleChecklistLine(original, 2);

    expect(checked).toBe('# Tasks\n\n- [x] First\n- [x] Second\n- [ ] Third');
    expect(toggleChecklistLine(checked, 2)).toBe(original);
    expect(toggleChecklistLine(original, 3)).toBe('# Tasks\n\n- [ ] First\n- [ ] Second\n- [ ] Third');
  });

  it.each([
    { input: '- [ ] Task', expected: '- [x] Task' },
    { input: '* [x] Task', expected: '* [ ] Task' },
    { input: '+ [X] Task', expected: '+ [ ] Task' },
    { input: '  -   [ ]   Task  ', expected: '  -   [x]   Task  ' },
    { input: '\t* [ ]\tTask', expected: '\t* [x]\tTask' },
    { input: '- [ ]', expected: '- [x]' },
  ])('preserves checklist formatting in $input', ({ input, expected }) => {
    expect(toggleChecklistLine(input, 0)).toBe(expected);
  });

  it('preserves mixed line endings and trailing newlines exactly', () => {
    const original = '# Tasks\r\n- [ ] A\n- [x] B\r- [ ] C\r\n';
    const expected = '# Tasks\r\n- [ ] A\n- [ ] B\r- [ ] C\r\n';
    expect(toggleChecklistLine(original, 2)).toBe(expected);
    expect(toggleChecklistLine(expected, 2)).toBe(original);
  });

  it('uses the line indices produced by parseMarkdownBlocks', () => {
    const markdown = '# Notes\n\nText\n\n- [ ] Read\n- [x] Write';
    const checklist = parseMarkdownBlocks(markdown).filter((block) => block.type === 'checklist');
    expect(checklist).toHaveLength(2);
    const first = checklist[0];
    if (!first || first.type !== 'checklist') throw new Error('Missing checklist block');

    const toggled = toggleChecklistLine(markdown, first.lineIndex);
    expect(toggled).toBe('# Notes\n\nText\n\n- [x] Read\n- [x] Write');
    expect(parseMarkdownBlocks(toggled)).toContainEqual({
      type: 'checklist',
      lineIndex: 4,
      checked: true,
      text: 'Read',
    });
  });

  it('does not modify checklist-looking lines inside fenced code', () => {
    const markdown = [
      '- [ ] Before',
      '```md',
      '- [ ] Literal',
      '- [x] Also literal',
      '```',
      '- [ ] After',
    ].join('\n');

    expect(toggleChecklistLine(markdown, 2)).toBe(markdown);
    expect(toggleChecklistLine(markdown, 3)).toBe(markdown);
    expect(toggleChecklistLine(markdown, 5)).toBe(markdown.replace('- [ ] After', '- [x] After'));
  });

  it('does not toggle a line inside an unclosed code fence', () => {
    const markdown = '```md\n- [ ] Example\n- [x] Example 2';
    expect(toggleChecklistLine(markdown, 1)).toBe(markdown);
    expect(toggleChecklistLine(markdown, 2)).toBe(markdown);
  });

  it.each([-1, 0.5, 10, Number.NaN, Number.POSITIVE_INFINITY])('ignores invalid or out-of-range line index %s', (index) => {
    const markdown = '- [ ] Task\n- [x] Done';
    expect(toggleChecklistLine(markdown, index)).toBe(markdown);
  });

  it.each(['', 'plain text', '# Heading', '- ordinary item', '- [y] Invalid', '[ ] No marker', '1. [ ] Ordered'])('leaves non-checklist lines unchanged: %s', (markdown) => {
    expect(toggleChecklistLine(markdown, 0)).toBe(markdown);
  });

  it('refuses to modify Markdown above the document length cap', () => {
    const markdown = '- [ ] Task\n' + 'x'.repeat(200_000);
    expect(toggleChecklistLine(markdown, 0)).toBe(markdown);
  });
});
