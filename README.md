# Pixel HQ Clone — Student, IT & Music Edition

An interactive Vietnamese-first pixel-art office workspace built with Next.js 16, React 19, TypeScript, and Tailwind CSS v3. Inspired by `bnhan2710/pixel-hq` and expanded for IT students with Pomodoro-linked office scenes, offline IT tools, a 16x16 Pixel Figure Studio, an in-browser Pixel MusicBox, and optional local `9Router` AI Desk Chat.

## Key Features
- **Interactive Pixel Office (`OfficeScene`):** Drag-and-drop desks, pet status lifecycles (`working`, `thinking`, `shipped`, `idle`), paper pile `/compact` cleanup, SP tiers, plant growth/droop, window time-of-day phases, and Git Clash detection.
- **Study & Pomodoro Sync:** Focus timer synced directly to office agent states, Kanban deadlines, and exam countdowns.
- **IT Workspace:** XSS-safe Markdown AST notes, 24 IT Cheat Sheets (Git, Linux, SQL, DSA), Git Worktree/Clash simulator, and 6 offline developer utilities.
- **16x16 Pixel Figure Studio & 4 Themes:** Custom pixel sprite editor with CSS `--px-*` tokens, Backup JSON v1 import/export, and 4 persistent themes (`Catppuccin Mocha` default, `Daylight Light`, `Nord`, `Gruvbox`).
- **In-Browser Pixel MusicBox (`Ctrl+Shift+M`):** Web Audio 5-channel Ambient Mixer, 3 offline 8-bit Chiptune Lo-fi loops, local MP3/WAV/OGG playlist, `youtube-nocookie.com` embed playlist, and persistent status-bar equalizer.
- **Hybrid Local `9Router` Integration:** Optional server-side `/api/router-status` & SSE `/api/agent-chat` strictly bound to `127.0.0.1:20128` with secret stripping and graceful offline fallback.

## Tech Stack
- **Framework:** Next.js 16 (`--webpack` via `scripts/run-next.cjs`), React 19, TypeScript 5.8
- **Styling & UI:** Tailwind CSS v3, `DESIGN.md` & `tokens.json` semantic variables, `lucide-react`, `@radix-ui/react-dialog`, `@radix-ui/react-tabs`
- **Testing:** Vitest (`vitest run`) & `tsc --noEmit`

## Local Development
```bash
npm install
npm run typecheck
npm test
npm run build
npm run dev
```

## Verification Summary
- **TypeScript:** `npm run typecheck` (`tsc --noEmit`) — exit `0`
- **Unit & Integration Tests:** `npm test` (`vitest run`) — `3/3` files, `560` passed (`0` skipped), exit `0`
- **Production Build:** `npm run build` (`node scripts/run-next.cjs build --webpack`) — exit `0`
- **Visual & Live AI QA:** Verified at `1440x900` & `390x844` across themes with `0` console errors, `0px` horizontal overflow, and live `9Router` SSE chat.
