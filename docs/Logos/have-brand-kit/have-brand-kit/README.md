# AutoPharm / H.A.V.E brand kit — implementation reference

This folder is the source of truth for the new logo and its animations. It is written so a coding agent (Codex) can implement it in the AutoPharm monorepo without the design canvas.

## Contents

| Path | What it is |
|---|---|
| `svg/mark-light.svg`, `svg/mark-dark.svg` | Static mark for light / dark backgrounds |
| `svg/mark-cracked-light.svg`, `svg/mark-cracked-dark.svg` | Cracked mark (static error state) |
| `svg/app-icon.svg` | App icon (dark tile, radius 36 on 156) |
| `png/*-1024.png` | Transparent 1024 px PNG exports of the above |
| `react/brand.ts` | Colors, font, mark geometry, crack and loading-arc constants |
| `react/MarkParts.tsx` | Shared SVG building blocks (masks, pill halves, smile) |
| `react/Marks.tsx` | Components: `AutoPharmMark`, `CrackedMark`, `LogoReveal`, `LoadingMark`, `SuccessMark`, `SadMark`, `IdleMark`, `AutoPharmWordmark`, `HaveWordmark` |
| `react/logo-animations.css` | All keyframes (imported by `Marks.tsx`) |
| `react/index.ts` | Barrel export |
| `react/preview.png` | Screenshot of every component rendered |
| `demos/*.html` | Standalone, dependency-free demos of each animation (open in Chrome). These are the visual spec. |

The React files are TypeScript, type-check under `strict` + `noUncheckedIndexedAccess`, and depend only on React 18+.

## Where it should live in the repo

Suggested: `packages/ui/src/brand/` (shared by Terminal, Hub, Advisor and Admin), exported from the `packages/ui` barrel. Keep `logo-animations.css` next to the components.

## Logo meaning (keep these intact)

- Capsule split in two halves: **Auto** (lighter, circuit traces cut in) + **Pharm** (darker, prescription sheet cut in).
- The third circuit trace runs out from the seam, turns 90° and exits the pill edge.
- A smile curve parallel to the pill = the satisfied patient.
- H.A.V.E (the product) uses the same mark as AutoPharm (the company); only the wordmark differs.

## Colors

| Token | Light background | Dark background |
|---|---|---|
| Auto half | `#A796E6` | `#8C7BD8` |
| Pharm half + smile | `#5D5296` | `#D9D0FF` |
| Wordmark "Auto" / H.A.V.E dots | `#5D5296` | `#B3A4F0` |
| Wordmark "Pharm" / "H.A.V.E" letters | `#232136` | `#FFFFFF` |
| Tagline | `#5E5878` | `#B4AECB` |

Dark background reference: `#232136`. Light surface: `#F7F6FB`.

## Typography

Wordmarks use **Plus Jakarta Sans** (Auto 500, Pharm 800, H.A.V.E 800, tagline 600 at 12 px, letter-spacing 0.16em). The Terminal must not depend on a runtime CDN (tech-stack §12.3), so bundle the font locally, e.g. `@fontsource/plus-jakarta-sans` or self-hosted woff2 files.

## Components and usage

```tsx
import { AutoPharmMark, CrackedMark, LogoReveal, LoadingMark, SuccessMark, SadMark, IdleMark,
         AutoPharmWordmark, HaveWordmark } from "@autopharm/ui/brand";

<AutoPharmMark theme="dark" size={40} />                       // headers, nav
<LogoReveal theme="light" size={96}><HaveWordmark /></LogoReveal> // splash / first load
<CrackedMark animated size={72} />                             // error states
<LoadingMark size={32} />                                      // any wait > 500 ms (NFR-5)
<SuccessMark size={120} />                                     // payment confirmed / order collected
<SadMark size={120} />                                         // order cancelled / expired / failed attempt
<IdleMark theme="dark" size={240} />                           // Terminal attract screen
```

All components accept `theme: "light" | "dark"`, `size` (px) and `title` (accessible name; pass `""` when visible text already names it). One-shot animations replay when the component remounts — change its React `key` to replay.

| Where | Component |
|---|---|
| Terminal attract screen (FR-1) | `IdleMark` on the right panel; see `demos/kioskidle.html` for the full 1024×600 layout |
| App first load / splash | `LogoReveal` with the app's wordmark |
| Designed error states (FR-71, FR-72), 404 | `CrackedMark animated` above the message; it must still offer a forward action |
| Loading (NFR-5) | `LoadingMark` |
| Payment success, collection complete | `SuccessMark` |
| Order cancelled, collection expired (FR-99b), payment declined/failed attempt (FR-56), refund issued | `SadMark`. Use `CrackedMark` only for system errors (something broke), and `SadMark` for business outcomes (something didn't happen) |
| Static uses (favicons, PDFs, email) | `svg/` or `png/` files |

The Advisor prescription PDF currently uses `docs/Logos/AutoPharm logo.png`; replace it with `png/mark-light-1024.png` (or the SVG) once approved.

## Animation specs

All easing curves and keyframes are in `logo-animations.css`; timings below are what to preserve.

1. **Logo reveal: 2.4 s, plays once**
   - 0–0.7 s: smile draws in (stroke-dashoffset, ease-out).
   - 0.5–1.1 s: halves slide in from ±28 units along the pill axis and snap together with a small overshoot.
   - 1.15–1.65 s: all three circuit traces draw in **at the same time**; nodes pop in at 1.55 s.
   - 1.7–2.3 s: wordmark fades in, sliding 14 px from the left.
2. **Error: about 1.05 s, plays once, holds the cracked state.** Mark only; wordmarks never crack.
   - 0–0.55 s: shake (±4 px, ±2°).
   - 0.55 s: swap to two clipped pieces, which spring apart to the cracked pose (piece A `translate(-5,2) rotate(-4° about 40,60)`, piece B `translate(5,-2) rotate(4° about 70,60)`). Hairline cracks fade in and three chips pop out.
3. **Loading: 1.9 s loop.** A circle (cx 42.3, cy 42.3, r 53.6, pathLength 360) whose resting arc equals the smile. Two independent animations run on the arc, so the motion never stops mid-loop:
   - Rotation: rests 0–8%, then one continuous turn to −360° with `cubic-bezier(.55,0,.2,1)`. Its slow start is the front end creeping forward while the arc shrinks; it then accelerates through the turn and decelerates into the resting smile.
   - Length: 77.6° → 16° (8–28%, contracts left → right) → over-expands to 150° (28–60%) → back to 77.6° (60–100%), each step eased in-out.
4. **Success: 1.3 s, plays once.** The pill nods (+9°, −4°, +1.5°, 0 about its centre), the whole mark hops 4 px up, and the smile widens into a grin and settles back.
5. **Sad: 1.6 s, plays once, holds the sad state.** The exact opposite of Success: the smile flattens (30%), then turns into a frown (70%) and settles. At the same time the pill droops (+11°, settling at +8° about its centre) and the whole mark sinks 5 px, settling at 3 px. Browsers without CSS `d: path()` (Safari) cross-fade from the smile to a static frown instead.
6. **Kiosk idle: continuous loop.** The mark floats 5 px over 6 s, tilts ±2° over 6 s, the smile gently widens and relaxes over 6 s, and the circuit cuts pulse over 3 s. The "Touch to start" button has a soft 2.4 s glow.

## Accessibility and compatibility

- `@media (prefers-reduced-motion: reduce)` disables every animation; elements then show their final, static state. Keep that behaviour.
- `LoadingMark` has `role="status"`.
- The smile shape change in Success, Sad and Idle uses CSS `d: path()`, which works in Chrome, Edge and Firefox. In Safari the Success and Idle smile simply stays still (the rest still plays); Sad cross-fades to a static frown so the meaning is never lost. The Terminal runs Chrome.
- SVG ids come from `useId()`, so multiple marks on one page don't collide.
- The cracked mark uses a larger viewBox (`-14 -14 148 148`), so at the same `size` it draws slightly smaller than the normal mark. Bump `size` by about 20% if they must match.
