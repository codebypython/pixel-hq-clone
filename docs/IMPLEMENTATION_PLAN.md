# Pixel HQ Clone — Implementation Plan

**Root:** `D:\Development\Industry\projects\pixel-hq-clone`
**Product:** Standalone pixel-art workspace for Vietnamese IT students and music lovers.
**Reference:** `bnhan2710/pixel-hq` for workspace concepts and interaction patterns.

## 1. Architecture and platform constraints

| Layer | Decision | Constraint |
|---|---|---|
| Framework | Next.js 16 App Router | Standalone application; no upstream runtime dependency |
| UI | React 19, TypeScript strict | Client islands for interactive workspace features |
| Styling | `tailwindcss@^3.4.19`, PostCSS, Autoprefixer | Never install Tailwind v4 or its PostCSS plugin |
| Compiler | Matching `@next/swc-wasm-nodejs` | Required fallback on win32/ia32 |
| Bundler | Webpack | Development and production explicitly use `--webpack` |
| Runtime | Node.js 22.13+ | Verify actual ia32 runtime availability and SQLite support |
| Persistence | IndexedDB and localStorage | Local-first, versioned data, no mandatory account |
| Router integration | Node.js Route Handlers | Server-only credentials; optional local 9Router |
| Localization | Vietnamese-first UTF-8 | English technical terminology; configurable 12/24-hour clock |

### 1.1 Windows 32-bit build contract

- Route `dev`, `build`, and `start` through `scripts/run-next.cjs`.
- Resolve the installed Next CLI with `require.resolve`; never assume a global installation.
- Map `dev` to `next dev --webpack`, `build` to `next build --webpack`, and `start` to `next start`.
- On win32/ia32, preflight the matching WASM package and select Next's supported WASM fallback.
- Validate the pinned Next version's SWC loader behavior; fail clearly instead of silently using Turbopack.
- Preserve CLI arguments, environment, exit codes, and termination signals; avoid shell-dependent syntax.
- Keep `next`, React packages, and SWC versions compatible and commit the npm lockfile.
- Configure server Webpack externals for `node:sqlite` as `commonjs node:sqlite`; never bundle it into client code.
- Load SQLite lazily on the Node runtime. Missing SQLite disables database key lookup, not the application.
- Use `@tailwind base`, `@tailwind components`, `@tailwind utilities`; scan `src/**/*.{ts,tsx}`.
- Prefer bounded sprite sheets and small dependencies; avoid native canvas and native database add-ons.

## 2. Pixel HQ Core

### 2.1 Themes and rendering

| Theme | Base | Surface | Deep | Accent |
|---|---|---|---|---|
| Catppuccin Mocha (default) | `#1e1e2e` | `#181825` | `#11111b` | `#89b4fa` |
| Light | `#eff1f5` | `#e6e9ef` | `#dce0e8` | `#1e66f5` |
| Nord | `#2e3440` | `#3b4252` | `#242933` | `#88c0d0` |
| Gruvbox | `#282828` | `#3c3836` | `#1d2021` | `#fabd2f` |

- Apply semantic CSS variables through `data-theme`; persist preference before hydration to prevent flashing.
- Render original pixel sprites on a logical tile grid with integer scaling and `image-rendering: pixelated`.
- Separate static scenery from animated entities; use one animation scheduler and respect reduced motion.

### 2.2 Domain model

```ts
type Species = 'claude' | 'codex' | 'opencode' | 'antigravity' | 'hermes' | 'pi';
type Lifecycle = 'working' | 'needs-you' | 'shipped' | 'idle' | 'snooze' | 'alarm';
interface Desk {
  id: string; floorId: string; species: Species; name: string;
  x: number; y: number; state: Lifecycle; hp: number; sp: number;
  paperCount: number; helperIds: string[]; wakeAt?: number;
  taskId?: string; worktree?: string; updatedAt: number;
}
interface Floor { id: string; name: string; spaceId: string; deskIds: string[] }
interface Space { id: string; name: string; color: string; floorIds: string[] }
interface FocusSession {
  id: string; deskId: string; taskId?: string; phase: 'focus' | 'short' | 'long';
  endAt: number; remainingMs?: number; completed: boolean;
}
```

### 2.3 Interaction and simulation rules

| Feature | Implementation contract |
|---|---|
| Desks | Pointer capture, grid snapping, collision checks, keyboard movement, cancel/undo |
| Lifecycle | Explicit reducer events; `idle → working → needs-you/shipped → idle`; snooze wakes to alarm |
| HP and paper | HP represents remaining context; clamp 0–100; paper accumulates with usage; `/compact` resets local pile |
| SP | Separate 0–100 stamina; consume during focus and restore during breaks; never block actual requests |
| Interns/helpers | Assign lightweight helper entities to a parent desk; prevent cycles and orphan references |
| Windows and clock | Local-time dawn/day/dusk/night palettes; minute-aligned clock updates |
| Dot-matrix board | Rotate deadlines, focus status, completed tasks, and provider availability |
| Plant | Grow from completed focus sessions; droop after inactivity; recover without data loss |
| Server rack | Show sanitized router health and active requests, never credential or prompt content |
| Water cooler | Idle gathering animation and optional break reminders |
| Spaces/Metro Lines | Group floors by space; render color-coded navigation routes and active stops |
| Needs-You bell | Aggregate pending desks across floors; jump to desk and acknowledge explicitly |
| Floor Switcher | Ctrl + backtick cycles floors; preserve per-floor layout and selection |
| Hotkeys | `?` opens shortcut help; ignore editable targets and active IME composition |

- Treat locally simulated HP and completion as estimates; never claim remote compaction without confirmation.
- Persist domain events after valid transitions; derive visual state rather than storing animation frames.

## 3. Hybrid 9Router integration

### 3.1 Security boundary

- Pin upstream origin to `http://127.0.0.1:20128`; do not accept client-supplied hosts, paths, or headers.
- Resolve the key from `NINE_ROUTER_API_KEY`, otherwise a configured read-only SQLite database.
- Use a fixed, schema-validated query adapter; never accept SQL or database paths from HTTP requests.
- Keep secrets in server-only modules; prohibit `NEXT_PUBLIC_` keys, credential logging, and raw upstream errors.
- Restrict handlers to local/trusted origins, reject cross-origin requests, and apply body and concurrency limits.
- Disable upstream redirects, use bounded timeouts, propagate cancellation, and return `Cache-Control: no-store`.

### 3.2 API contracts

```ts
interface RouterStatus {
  mode: 'connected' | 'client-fallback';
  providers: { id: string; name: string; available: boolean }[];
  chatAvailable: boolean;
}
interface AgentChatRequest {
  deskId: string; model: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
}
type ChatEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; source: 'router' | 'offline' }
  | { type: 'error'; code: string };
```

| Endpoint | Behavior |
|---|---|
| `GET /api/router-status` | Fetch pinned `/api/providers`; construct an explicit public-field allowlist; return HTTP 200 with `client-fallback` and empty providers when offline |
| `POST /api/agent-chat` | Validate JSON, desk ID, bounded message history, model syntax, and configured prefix allowlist before forwarding |
| `huynhhao/*` | Map history to Responses API input; POST `/v1/responses`; normalize output-text delta events |
| Other allowed prefixes | POST `/v1/chat/completions`; normalize `choices[].delta.content` events |
| Streaming | `text/event-stream; charset=utf-8`; emit JSON `data:` frames separated by blank lines and one terminal event |
| Offline mode | Return clearly labeled local guidance when disconnected or unconfigured; never fabricate provider responses |

- Reject invalid input with 400, forbidden prefixes with 403, oversized requests with 413, and throttled requests with 429.
- Parse SSE incrementally across UTF-8 and chunk boundaries; never forward raw upstream frames or response headers.
- After a partial upstream stream, emit a sanitized terminal error rather than silently switching to offline output.
- `client-fallback` means local UI functionality only; browsers never contact 9Router or receive its keys.

## 4. Three student and IT pillars

| Pillar | Features | Acceptance behavior |
|---|---|---|
| Focus and study | Pomodoro, desk-linked sessions, Kanban, Exam Countdown | Reload-safe timer; task progress and deadlines visible on the office floor |
| IT Workspace | Markdown notes, cheat sheets, worktree visualization, offline tools | Safe rendering and useful operation without a router connection |
| Figure Studio | 16×16 pixel editor, custom desk figures, Backup JSON v1 | Editable original sprites and validated portable workspace data |

### 4.1 Focus and study

- Default to 25/5/15-minute phases with a long break every four focus sessions; allow customization.
- Use absolute deadlines, reconcile after tab suspension, and deduplicate completed sessions across tabs.
- Kanban columns: Backlog, Doing, Done; support reorder, desk assignment, estimates, and keyboard movement.
- Store exam dates with explicit timezone semantics; default to `Asia/Ho_Chi_Minh` and distinguish overdue exams.

### 4.2 IT Workspace

- Parse Markdown into an AST; render allowlisted nodes, disable raw HTML, and reject unsafe URL schemes.
- Bundle searchable Git, Linux, SQL, and DSA cheat sheets with Vietnamese explanations and copyable examples.
- Visualize manually entered/imported Git worktrees; display Clash sparks for overlapping branch/file assignments.
- Never execute shell commands or inspect arbitrary local repositories from browser input.
- Six offline tools: JSON formatter, Base64 codec, URL codec, Unix timestamp converter, UUID generator, color converter.
- Run conversions locally; enforce input limits and display actionable validation errors.

### 4.3 Figure Studio and backup

- Provide 16×16 indexed pixels, palette, transparency, pencil, eraser, flood fill, mirror, undo/redo, and PNG export.
- Store custom figures separately from built-in species and validate exactly 256 pixel indices per frame.
- Backup envelope: `{ version: 1, exportedAt, settings, spaces, floors, desks, tasks, exams, sessions, notes, figures }`.
- Validate schema, size, IDs, references, and ranges before transactional import; preview replacement and retain rollback.
- Exclude API keys, database paths, credentials, local audio binaries, object URLs, and transient chat streams.

## 5. Pixel MusicBox

- Toggle with `Ctrl+Shift+M`; expose playback, mute, volume, source, and track in the Status Bar Mini-Player.
- Initialize a shared Web Audio context only after user interaction; route sources through a master gain stage.

| Source | Implementation |
|---|---|
| Ambient | Five independent channels: rain, wind, cafe, fireplace, keyboard; per-channel gain and mute |
| Chiptune | 8-bit-style square/triangle/noise voices, tempo control, sequencer, and original patterns |
| Local Audio | File picker, playlist queue, browser-supported decoding, object URL cleanup on removal |
| YouTube | Opt-in `https://www.youtube-nocookie.com/embed/` playlist iframe; validate IDs and restrict embed origins |
| Pomodoro sync | Optional focus preset, break fade, completion chime, and restoration of previous volume |

- Suspend unused audio nodes; handle autoplay restrictions and unavailable embeds without blocking the workspace.
- Keep YouTube playback separate from Web Audio mixing; never download or extract third-party audio.

## 6. Exact target file tree

Brace groups enumerate individual files; generated output, local secrets, and dependency directories are excluded.

```text
pixel-hq-clone/
├── .env.example
├── .gitignore
├── README.md
├── package.json
├── package-lock.json
├── next.config.ts
├── next-env.d.ts
├── tsconfig.json
├── postcss.config.cjs
├── tailwind.config.ts
├── eslint.config.mjs
├── vitest.config.ts
├── playwright.config.ts
├── docs/IMPLEMENTATION_PLAN.md
├── scripts/run-next.cjs
├── public/sprites/{office,agents,helpers,props}.png
├── src/
│   ├── app/
│   │   ├── {layout,page}.tsx
│   │   ├── globals.css
│   │   └── api/{router-status,agent-chat}/route.ts
│   ├── components/
│   │   ├── shell/{AppShell,StatusBar,Hotkeys,FloorSwitcher,NeedsYouBell}.tsx
│   │   ├── office/{Office,Desk,Scenery,Helpers,MetroLines,DotMatrix,AgentChat}.tsx
│   │   ├── study/{Pomodoro,Kanban,ExamCountdown}.tsx
│   │   ├── workspace/{MarkdownNotes,CheatSheets,Worktrees,OfflineTools}.tsx
│   │   ├── studio/{FigureStudio,BackupPanel}.tsx
│   │   └── music/{MusicBox,MiniPlayer,AmbientMixer,Chiptune,LocalAudio,YouTube}.tsx
│   ├── lib/
│   │   ├── core/{types,reducer,simulation,grid,themes,hotkeys}.ts
│   │   ├── storage/{database,backup,schema}.ts
│   │   ├── router/{contracts,client}.ts
│   │   ├── server/{router,credentials,sqlite,validation,sse}.ts
│   │   ├── study/{timer,deadlines}.ts
│   │   ├── workspace/{markdown,tools,worktrees}.ts
│   │   ├── studio/pixels.ts
│   │   └── music/{engine,ambient,synth,sync}.ts
│   ├── content/{git,linux,sql,dsa}.ts
│   └── state/{WorkspaceProvider.tsx,store.ts}
└── tests/
    ├── unit/{core,timer,backup,markdown,tools,music}.test.ts
    ├── integration/{router-status,agent-chat}.test.ts
    └── e2e/{office,study,workspace,studio,music}.spec.ts
```

## 7. Delivery sequence and verification matrix

**Sequence:** Platform bootstrap → office reducer and persistence → router boundary → study tools → studio → MusicBox → release checks.

| Check | Verification | Pass condition |
|---|---|---|
| [ ] Platform | `npm ci`, `npm run dev`, `npm run build`, `npm start` | Webpack production build and startup succeed; verify WASM on actual win32/ia32 |
| [ ] Quality | `npm run typecheck`, `npm run lint`, `npm test` | Strict TypeScript, ESLint, and unit/integration suites pass |
| [ ] Core | Exercise four themes, six species, lifecycle, desk drag, helpers, scenery | Correct transitions, collision handling, persistence, and reduced motion |
| [ ] Navigation | Exercise Spaces, Metro Lines, bell, floor cycling, and `?` | Keyboard accessible; no shortcut interception during typing |
| [ ] Router | Mock connected, offline, missing-key, malformed, and timeout responses | Correct API selection, safe fallback, normalized SSE, cancellation |
| [ ] Secrets | Inspect client bundles, network payloads, logs, errors, and backups | No credential disclosure or browser-to-router requests |
| [ ] Study | Simulate suspended tabs, reloads, phase changes, and overdue exams | No duplicate completion; correct desk and task linkage |
| [ ] IT | Test hostile Markdown fixtures, cheat sheets, clashes, and six tools | No executable markup; all tools work offline |
| [ ] Studio | Draw, undo, export, round-trip backup, import invalid fixtures | Pixel fidelity, validated references, atomic rollback |
| [ ] Music | Test five channels, synth, files, embed opt-in, and focus sync | User-initiated playback, correct cleanup, graceful source failure |
| [ ] End-to-end | `npm run test:e2e` on supported Playwright host; manual ia32 smoke test | Responsive layouts, Vietnamese text, keyboard navigation, offline router resilience |

**Definition of done:** All checks pass with recorded platform evidence. Unsupported ia32 runtime/compiler combinations are documented blockers, not assumed successes.
