# Pixel HQ Design Governance

## Design intent

Pixel HQ is a Vietnamese-first, local-first pixel-art workspace. The interface combines a calm, readable application shell with deliberately crisp, low-resolution sprite art. UI color is semantic and theme-aware; sprite color is indexed through dedicated pixel palette variables.

## Themes and semantic palette

Catppuccin Mocha is the default. The root palette is also exposed explicitly as `[data-theme="mocha"]`. Set `data-theme` to `light`, `nord`, or `gruvbox` on the application root to select an alternate theme. Persist the selection before hydration to avoid a flash of the default theme.

| Theme | Canvas | Surface | Elevated | Accent | Primary ink |
|---|---|---|---|---|---|
| Catppuccin Mocha (default) | `#11111b` | `#1e1e2e` | `#181825` | `#89b4fa` | `#cdd6f4` |
| Light | `#dce0e8` | `#eff1f5` | `#e6e9ef` | `#1e66f5` | `#4c4f69` |
| Nord | `#242933` | `#2e3440` | `#3b4252` | `#88c0d0` | `#eceff4` |
| Gruvbox | `#1d2021` | `#282828` | `#3c3836` | `#fabd2f` | `#ebdbb2` |

Use the semantic custom properties defined in `src/app/globals.css`: `--bg-canvas`, `--bg-surface`, `--bg-elevated`, `--fg-primary`, `--fg-muted`, `--border-subtle`, `--accent-primary`, `--accent-fg`, and the three `--status-*` properties. Components must not select colors by theme name or introduce parallel hardcoded palettes.

### Pixel sprite palette

All sprite colors belong in CSS custom properties prefixed `--px-`, including the named palette in `globals.css` and `tokens.json`. Sprite sheets and generated pixel art should use this palette as their source of truth. Preserve integer scaling and crisp edges with `image-rendering: pixelated`; do not apply smoothing, blur, or fractional scaling to pixel art.

## Typography

- Use the configured `--font-sans` stack for interface copy and `--font-mono` for code, IDs, timers, and dot-matrix-style readouts. Fall back to system sans-serif and monospace respectively.
- Use a clear hierarchy: compact labels, readable body text, and restrained display headings. Do not use pixel fonts for long-form text, controls, or Vietnamese content.
- Keep technical terms intact where useful; ensure the chosen font supports Vietnamese diacritics.
- Use tabular numerals for clocks, timers, and aligned numeric status displays where available.
- Do not encode meaning through font weight or color alone.

## Spacing, shape, and layout

- Base spacing on a 4px rhythm. Prefer 4, 8, 12, 16, 24, 32, and 48px steps; use intermediate values only when a measured layout requires them.
- Group related controls closely, separate sections consistently, and keep interactive targets at least 44×44 CSS pixels where practical.
- Use subtle borders and restrained corner radii for application surfaces. Keep sprite geometry square and grid-aligned.
- Prevent horizontal page overflow at narrow viewports. Allow dense panels to scroll within their own bounds rather than clipping essential controls.
- Reserve elevation for layered application surfaces; do not use shadows or gradients that soften pixel art.

## Boundary states

Every asynchronous or data-backed region must define and render the applicable boundary states. Keep state changes announced accessibly, and retain a useful layout while content changes.

1. **Loading Skeleton** — Match the expected content geometry with non-interactive placeholders. Mark the region as busy, avoid fabricated content, and honor reduced-motion preferences.
2. **Empty + CTA** — Explain what is absent in plain language and provide one clear, relevant next action. Do not present an empty state as an error.
3. **Error + Retry** — State the recoverable problem without exposing secrets, raw upstream errors, or stack traces. Provide a keyboard-accessible retry action and preserve user input when safe.
4. **Overflow** — Keep content reachable when it exceeds its container. Use bounded scrolling or responsive wrapping, provide visible focus and scroll affordances, and never hide essential actions or create page-level horizontal overflow.

## Accessibility and WCAG 2.1 AA

- Normal text must meet a contrast ratio of at least 4.5:1 against its rendered background. Large text (at least 18pt regular or 14pt bold) must meet at least 3:1.
- UI boundaries, meaningful icons, focus indicators, and graphical objects necessary to understand or operate a control must meet at least 3:1 against adjacent colors.
- Validate actual foreground/background pairings for every theme, including muted text, accent controls, status messaging, borders, and hover/focus states. A palette value alone does not guarantee a passing pairing. Adjust the pairing or add an opaque, contrast-tested backing surface when needed.
- Never communicate status through color alone; pair status colors with text, an icon, or another non-color cue. Do not use `--accent-fg` on `--accent-primary` unless the resulting pairing passes the applicable contrast threshold.
- Provide visible keyboard focus, semantic labels, keyboard operation, sufficient target sizes, and meaningful accessible names. Respect `prefers-reduced-motion`.
- Verify contrast in all four themes, with particular attention to Light theme muted text and accent controls.

## Source and token governance

- **Strict zero-hex-in-TSX policy:** no hex color literals in any `.tsx` file. Enforce with a source scan or lint rule in CI.
- UI color values must come from semantic CSS variables. Pixel sprite colors must come only from CSS custom properties named `--px-*`.
- Do not introduce inline color literals, theme-specific component branches, or duplicate token values in components.
- Keep `tokens.json` and `globals.css` aligned. Review every token change for contrast, theme parity, and sprite consistency.
- Use Tailwind v3-compatible CSS and the existing semantic color and font mappings. Do not replace the required Tailwind directives with v4 syntax.
- Animations are decorative: keep them short and purposeful, and disable or simplify them under reduced motion.

## Motion and rendering

The shared stylesheet provides `px-blink`, `px-float`, `px-clash-spark`, `px-eq-bar`, and `px-confetti` keyframes. Apply them only to suitable decorative elements. Prefer shared scheduling for many animated entities; do not persist animation frames as domain state. Respect reduced motion for every animation.
