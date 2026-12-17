# Implementation Plan Security & Architecture Review

**Decision:** Conditional no-go for Phase 2–4 until all P0 items below are implemented and tested. The plan contains strong security intentions, but several requested controls are not precise enough to implement or verify as written.

## Severity summary

| Severity | Finding | Required before |
|---|---|---|
| P0 | Router SSRF, secret redaction, SQLite handling, and model routing lack enforceable detail | Phase 2 |
| P0 | Markdown, rename, and backup import need concrete sanitization rules | Phase 3 |
| P0 | Web Audio lifecycle and YouTube embed validation need testable cleanup guarantees | Phase 4 |
| P1 | Offline tools need ReDoS, output, and error-boundary limits | Phase 3 |
| P1 | Windows ia32 fallback and `node:sqlite` bundling need runtime proof | Release |
| P1 | WCAG contrast, theme tokens, mobile overflow, and focus trapping need gates | Release |
| P2 | Several API, backup, and lifecycle behaviors need regression tests | All phases |

## Findings and exact mitigations

### P0 — Router SSRF and credential isolation

| Finding | Risk | Required mitigation |
|---|---|---|
| “Pin upstream origin” is not yet an executable invariant for both handlers. | Host or path manipulation can turn either route into an SSRF proxy. | In `/api/router-status` and `/api/agent-chat`, construct URLs only from a server-owned constant `http://127.0.0.1:20128`. |
| The plan does not explicitly rule out IPv6, DNS names, URL overrides, or redirects. | Alternate destinations can bypass the intended loopback boundary. | Reject client-supplied host, path, query, and headers; disable redirects; do not resolve or follow any host other than literal `127.0.0.1`. |
| Existing redirect, timeout, cancellation, and concurrency requirements need test coverage. | Redirects and slow or concurrent requests can leak credentials or exhaust resources. | Set a short connection/response timeout, propagate request cancellation, cap concurrent upstream requests, and return sanitized errors. |
| The planned public-field allowlist is useful, but nested provider payloads could still contain credentials. | Router status may disclose keys, tokens, or authorization metadata. | Recursively strip object keys matching `/key|token|secret|auth|pass/i` from every depth before serialization. |
| Redaction is not specified for chat output, SSE, errors, or logs. | Credentials can escape through error text or streamed data. | Never forward raw upstream bodies, headers, or exceptions; sanitize all objects recursively and log only fixed error codes and request IDs. |
| The credential fallback does not say how values are read from SQLite. | Database access could become mutable or client-controlled. | In `src/lib/server/sqlite.ts`, open SQLite read-only, use a fixed schema-validated prepared query, and never accept SQL, file paths, or table names from requests. |
| “Configured prefix allowlist” does not specify exact matching semantics. | Prefix confusion can route a forbidden model to a privileged API. | Define an explicit server-owned allowlist; compare normalized model prefixes exactly at a delimiter boundary, not with loose substring matching. |
| The `huynhhao/*` special route needs a precise rule. | Broad wildcard matching could bypass the allowlist or select the wrong upstream API. | Allow only the exact configured prefix and validated suffix syntax; test near-match and case-variation rejection. |
| `deskId`, messages, and model syntax need upper bounds and schema-level validation. | Oversized or malformed input can consume memory or trigger unexpected routing. | Enforce JSON content type, body-size cap, message-count cap, per-message and total-character caps, and strict role enums before any fetch. |
| Cross-origin handling is stated broadly but not tied to browser behavior. | CSRF can cause a local app to issue requests to a loopback service. | Validate `Origin` against the app origin, reject unexpected origins, and do not treat CORS as a CSRF control. |
| No explicit key lifecycle or response cache policy test is required. | Keys or chat output may persist in caches or diagnostics. | Keep `Cache-Control: no-store`; never include keys in responses, client state, backups, browser storage, or telemetry. |
| Offline guidance must not be confused with a real provider response. | UI can misrepresent synthetic output as remote agent behavior. | Preserve the existing `source: 'offline'` terminal event and label local guidance visibly; never switch to offline after partial streamed output. |

**Required router tests:** Stub fetch and assert both endpoints contact only the literal loopback origin and fixed paths; redirect responses are not followed; no request-controlled headers are forwarded; recursive secret fields never appear in status, SSE, errors, logs, or backups.

### P0 — Markdown XSS, rename injection, and backup import

| Finding | Risk | Required mitigation |
|---|---|---|
| AST rendering is required, but the permitted node and attribute sets are unspecified. | A renderer can accidentally reintroduce executable HTML or unsafe properties. | Parse Markdown to an AST, disable raw HTML, and render only explicit text, paragraph, heading, list, code, emphasis, and link nodes. |
| “Reject unsafe URL schemes” needs an exact policy. | Obfuscated or non-web schemes can execute script or trigger unsafe navigation. | Permit links only when URL parsing yields `http:` or `https:`; reject credentials in URLs, control characters, protocol-relative URLs, and all other schemes. |
| The plan does not state a zero-HTML-injection acceptance check. | A future implementation may use unsafe HTML rendering for convenience. | Enforce zero `dangerouslySetInnerHTML` in the Markdown path; add a lint or source check prohibiting its use in application components. |
| Inline desk rename has no input or display sanitization contract. | Names can inject markup into future renderers, layout controls, or exports. | Treat rename as plain text; trim, reject control characters, cap length, and render as a React text node. Never parse desk names as Markdown or HTML. |
| Backup v1 schema validation omits string and collection bounds. | A hostile backup can cause memory, rendering, or storage exhaustion. | Set a maximum import byte size, per-string length, array count, nesting depth, and total record count before schema traversal. |
| “Validate IDs, references, and ranges” does not define atomicity under partial failure. | Invalid references or storage errors can leave a corrupted workspace. | Validate the complete envelope and cross-references before writes; import in one transaction; retain the existing rollback behavior on any failure. |
| Backup import must not restore executable or secret-bearing fields. | Crafted JSON may smuggle credentials or transient runtime data. | Allow only the exact Backup JSON v1 keys; reject unknown keys or explicitly discard them, and never import API keys, paths, object URLs, or streams. |
| JSON parsing errors and invalid fixtures need user-safe handling. | Raw exceptions can expose implementation details or crash the panel. | Catch parse and validation failures at the import boundary; return stable error codes and actionable field paths, without raw stack traces. |

**Required content tests:** Include hostile Markdown links and raw HTML, rename strings containing markup and control characters, oversized backups, unknown fields, duplicate IDs, invalid references, and transaction rollback.

### P1 — Regex ReDoS and IT tools safety

| Finding | Risk | Required mitigation |
|---|---|---|
| The six offline tools need explicit limits despite running locally. | Large input can freeze the UI or exhaust memory. | Define a shared input-length cap and enforce it before parsing, regex use, encoding, or conversion. |
| Regex-based parsing has no complexity strategy. | Crafted input may cause catastrophic backtracking. | Avoid untrusted complex regexes; use bounded parsers or linear-time patterns, and test worst-case inputs against a fixed latency budget. |
| No output-size or match-count cap is defined. | Small inputs can produce huge output or many matches. | Cap output size and match count; stop processing when either cap is reached and show a safe, explicit limit error. |
| Tool error boundaries are unspecified. | One malformed input can crash a client island or expose stack details. | Wrap each tool operation in a local error boundary; convert exceptions to typed validation errors, never show stack traces, and keep the rest of the workspace usable. |
| JWT handling is not explicitly called out. | Users may mistake decoded claims for verified identity. | If JWT decoding is included, label it “decode only; signature not verified” next to the result; never imply authenticity or validate authorization from decoded claims. |
| Base64 and URL tools can have confusing Unicode behavior. | Incorrect output can lead to unsafe copy/paste or data loss. | Specify UTF-8 behavior, reject malformed encodings, and distinguish encode/decode errors from valid empty output. |

### P0 — Web Audio and browser resource lifecycle

| Finding | Risk | Required mitigation |
|---|---|---|
| “After user interaction” does not identify a guaranteed unlock path. | Autoplay restrictions can leave audio silently unavailable. | Create or resume the shared `AudioContext` only from an explicit user gesture; show a recoverable playback state when resume is rejected. |
| “Suspend unused audio nodes” does not guarantee disposal. | Repeated track changes can leak nodes and retain buffers. | Track every created `AudioNode`; on track switch and component unmount, disconnect nodes, stop active sources, clear references, and close or suspend the context only per shared-owner policy. |
| Shared context ownership is not specified. | One component may close audio still used by another. | Assign context ownership to `src/lib/music/engine.ts`; feature components acquire/release sources but do not independently close the shared context. |
| Object URL cleanup is mentioned only on removal. | Unmount and playlist replacement can leak browser memory. | Revoke every `URL.createObjectURL` URL on removal, replacement, decode failure, and unmount; clear the URL from state after revocation. |
| YouTube ID validation alone is insufficient. | An attacker can alter embed origin, path, or query parameters. | Build iframe URLs internally using `https://www.youtube-nocookie.com/embed/`; accept only validated video IDs and a fixed query allowlist. |
| Embed origin restrictions need a concrete browser policy. | Untrusted framing or navigation may be introduced later. | Set a restrictive iframe `allow` value and sandbox policy compatible with playback; validate the final URL origin and pathname immediately before render. |
| Audio failure behavior is not fully specified. | An unavailable source can block controls or leave stale playback state. | Handle rejected promises and decode failures; stop and clean up failed sources while keeping other workspace interactions available. |

**Required lifecycle tests:** Verify user-gesture unlock, rejected autoplay, repeated track switches, unmount cleanup, URL revocation on all paths, and rejection of malformed YouTube URLs.

### P1 — Windows ia32, build system, and visual accessibility

| Finding | Risk | Required mitigation |
|---|---|---|
| Windows support is a release constraint, but a successful build is not proof of runtime support. | `win32/ia32` may lack a compatible Node, SQLite, or SWC combination. | Record actual Node version, architecture, `node:sqlite` availability, Next/SWC versions, and build/start results on the target machine. Treat unsupported combinations as blockers. |
| WASM fallback behavior depends on the pinned Next version. | An assumed loader path may silently use an unsupported compiler or bundler. | Pin compatible Next and `@next/swc-wasm-nodejs`; verify `scripts/run-next.cjs` selects the documented WASM fallback on ia32 and fails clearly when unavailable. |
| Tailwind v3 is an explicit constraint, but dependency drift is possible. | Installing v4 or its PostCSS plugin can break styles and builds. | Pin Tailwind `^3.4.19` as specified, keep the lockfile committed, and add CI assertions rejecting Tailwind v4 and `@tailwindcss/postcss`. |
| `node:sqlite` externalization is stated, but client leakage needs verification. | Server-only database code could enter client bundles. | Keep SQLite imports in server-only modules, use the specified Webpack external `commonjs node:sqlite`, and inspect client bundles for SQLite and credential modules. |
| WCAG contrast is not a pass condition in the plan. | Semantic token choices may fail in one or more themes. | Measure text, controls, focus indicators, and status colors against WCAG 2.1 AA across all four themes; include Daylight Light as a mandatory high-risk fixture. |
| Theme colors are provided, but `.tsx` can bypass tokens. | Hardcoded colors create inconsistent contrast and theme failures. | Use semantic CSS variables for all UI colors; require zero hardcoded hex color literals in `.tsx`, enforced by lint or a source scan. |
| Responsive verification does not specify a viewport or overflow assertion. | Desktop layouts may clip or scroll horizontally on common phones. | Run Playwright at `390x844`; assert no horizontal page overflow and exercise office, chat, notes, backup, and MusicBox layouts. |
| Keyboard navigation is broad but focus-trap behavior is not tested. | Dialogs and panels can strand keyboard or screen-reader users. | Test every modal/dialog for focus entry, tab containment, Escape behavior, and focus restoration; test keyboard-only navigation and visible focus indicators. |
| Reduced motion is specified only for scenery. | Audio visualizers and transitions may still animate excessively. | Apply `prefers-reduced-motion` to all decorative animations and verify timers and controls remain understandable without motion. |

### P2 — Delivery and verification clarity

| Finding | Risk | Required mitigation |
|---|---|---|
| “All checks pass” does not define security test ownership or evidence. | Security controls may be implemented but not regress-tested. | Add named tests for router boundaries, sanitization, import limits, resource cleanup, and theme accessibility to the verification matrix. |
| Browser-to-router prohibition needs a direct network assertion. | A client regression could contact loopback with credentials or prompts. | In E2E, intercept requests and fail if the browser contacts `127.0.0.1:20128` directly. |
| The security plan does not state dependency or lockfile review. | A dependency change can affect Markdown parsing, Next, or audio behavior. | Review lockfile changes for runtime and security-sensitive packages; pin parser and framework versions and run audit policy checks. |

## Go/No-Go conditions for Phase 2–4

| Phase | Go only when | No-go trigger |
|---|---|---|
| Phase 2: Router boundary | Both routes use fixed loopback URLs and paths; redirects are disabled; recursive secret stripping, read-only fixed-query SQLite access, exact model-prefix allowlisting, body limits, and sanitized SSE are tested. | Any client-controlled destination, raw upstream error/body, credential disclosure, or unverified ia32 SQLite assumption. |
| Phase 3: Study, workspace, and backup | Markdown uses an allowlisted AST renderer with strict HTTP(S) links; rename is plain bounded text; Backup JSON v1 is size-bounded, allowlisted, reference-validated, and transactional; tools enforce input/output/match limits and safe errors. | Executable markup, unbounded parsing or regex work, partial import writes, or JWT output presented as signature-verified. |
| Phase 4: MusicBox | Audio unlock is user-gesture driven; nodes and object URLs are cleaned on every lifecycle path; YouTube URLs are internally constructed and strictly validated. | Audio-node or object-URL leaks, autoplay failure that blocks the UI, or arbitrary iframe origins/paths. |
| Release gate | Actual Windows win32/ia32 evidence is recorded where supported; Tailwind v3 and `node:sqlite` externalization are verified; WCAG 2.1 AA passes across four themes; `.tsx` has zero hardcoded hex; `390x844` has no horizontal overflow; focus traps pass. | Missing platform evidence, contrast failure in Daylight Light, client-bundle secret/SQLite leakage, mobile overflow, or keyboard focus failure. |

**Final recommendation:** Keep the stated architecture, but make the mitigations above acceptance criteria rather than implementation notes. Do not advance the affected phase on code review alone; require the listed automated tests and platform evidence.
