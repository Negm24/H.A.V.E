# Hub and Kiosk profile polish — 10 November 2026

## Scope and rendered result

One focused change replaces the target-like `◎` / `◉` profile symbols with a
shared head-and-shoulders SVG. It uses the existing inline SVG convention:
24-unit viewBox, 1.8 stroke, rounded lines, currentColor and 1em dimensions.
Both icons are decorative, hidden from assistive technology and non-focusable.
Visible English/Arabic labels remain. No icon-only action or dependency added.
Hub's portrait unpaid-warning substitution and accessible payment description,
separate paid/unpaid counts, purple/amber meaning, tile order, dimensions, navigation,
API requests, polling, authentication and deadlines are unchanged.

Source files:

- `frontend/shared/src/ui/controls.tsx`: reusable person SVG.
- `frontend/hub/src/features/account/pages/DashboardPage.tsx`: profile symbol.
- `frontend/kiosk/src/features/dashboard/pages/DashboardPage.tsx`: profile symbol.

Decision records: `frontend/CODEX-Increment-2.md`, `frontend/CODEX-Increment-3.md`,
`frontend/hub/hub-requirements.md`, `frontend/kiosk/kiosk-requirements.md`.
Coverage/evidence: `docs/maintenance/progress.md`, `docs/maintenance/ui-coverage.md`,
and this report. Root requirements and their embedded snapshots remain unchanged.

## Evidence

All screenshots use existing browser fixtures with fictional Hub/Kiosk Tester
identities and `example.test` email addresses. Sixteen before captures cover zero
and mixed counts; 48 after captures cover zero, collection-only, unpaid-only,
mixed, initial failed summary, and held/loading summary. Hub: 1440×900, 768×900,
375×900; Kiosk: exactly 1024×600; each in English and Arabic/RTL.
All eight after contact sheets were inspected, with original desktop, phone and
Kiosk images inspected for icon legibility and bilingual alignment. Before Hub
contact sheets and original Kiosk states were also inspected.

Artifacts are ignored/local in `frontend/test-results/ui-tour-2026-11-10/`.
They contain no live browser session. Links work in this existing checkout only.

| Surface | Before | After |
| --- | --- | --- |
| Desktop EN | [Before](../../frontend/test-results/ui-tour-2026-11-10/before-hub-1440-en-zero.png) | [After](../../frontend/test-results/ui-tour-2026-11-10/after-hub-1440-en-zero.png) |
| Tablet AR | [Before](../../frontend/test-results/ui-tour-2026-11-10/before-hub-768-ar-zero.png) | [After](../../frontend/test-results/ui-tour-2026-11-10/after-hub-768-ar-zero.png) |
| Phone EN | [Before](../../frontend/test-results/ui-tour-2026-11-10/before-hub-375-en-zero.png) | [After](../../frontend/test-results/ui-tour-2026-11-10/after-hub-375-en-zero.png) |
| Phone AR | [Before](../../frontend/test-results/ui-tour-2026-11-10/before-hub-375-ar-zero.png) | [After](../../frontend/test-results/ui-tour-2026-11-10/after-hub-375-ar-zero.png) |
| Kiosk EN mixed | [Before](../../frontend/test-results/ui-tour-2026-11-10/before-kiosk-1024-en-mixed.png) | [After](../../frontend/test-results/ui-tour-2026-11-10/after-kiosk-1024-en-mixed.png) |
| Kiosk AR mixed | [Before](../../frontend/test-results/ui-tour-2026-11-10/before-kiosk-1024-ar-mixed.png) | [After](../../frontend/test-results/ui-tour-2026-11-10/after-kiosk-1024-ar-mixed.png) |

The focused harness checked document direction, no horizontal overflow, profile
target dimensions, fixed Kiosk frame and content fit, portrait person/warning
visibility, and focus/scroll retention during existing visibility-triggered refresh.
No page errors. Failed/held first Kiosk summary renders no numeric collection claim;
Hub failed summary renders its existing translated unavailable message. This is
not full offline-app, physical-device, camera, provider or backend acceptance.

Reduced motion was emulated for captures. Inspection found `collection-attention`
still active in four Kiosk states: its normal rule outranks the reduced-motion
override. That newly evidenced cosmetic defect is a separate focused item. Do not
treat this first capture pass as successful Kiosk reduced-motion verification.
Other spacing, typography and established finite animations need no churn here.

## Verification

- Workspace typechecks: all five passed.
- Unit tests: 156 passed / 31 files with `pnpm exec vitest run --maxWorkers=2`.
  The initial `pnpm check` passed 112 tests but seven fork workers timed out starting;
  it did not complete. The bounded-worker rerun retained all tests/expectations.
- Four production builds passed using `pnpm build`. Existing bundle advisories remain.
- Unchanged Hub/Kiosk auth and shopping-recovery assertions: 58 passed, four opt-in
  live cases skipped; one login-heading timing failure passed its isolated one-worker
  rerun (59 distinct passing cases overall). The failed snapshot already contained
  the expected heading. No source/test expectations or timeouts were rewritten.
- Sixteen before and 48 after focused captures; after checks in `after-checks.json`.
- `git diff --check` passed for source. No backend change or test rerun warranted.

Logs: `development/ui-tour-2026-11-10-{check,unit-retry,build,browser,browser-retry}.local.txt`.
Initial sandbox Edge/listener isolation failed; approved host-side previews resolved
it. One render retry followed a navigation timeout. Only test execution settings and
isolated test origins changed. No verification used Docker containers mounting main.

## Preview in the existing checkout

Keep `codex/overnight-maintenance` checked out in `D:\Projects\AutoPharm` with
no pending personal work. No other checkout or live service is needed. In separate
PowerShell terminals run these two previews:

```powershell
Set-Location D:\Projects\AutoPharm\frontend
$env:BACKEND_ORIGIN = 'http://127.0.0.1:9'
pnpm --filter @have/hub exec vite --host 127.0.0.1 --port 5274 --strictPort
```

```powershell
Set-Location D:\Projects\AutoPharm\frontend\kiosk
$env:BACKEND_ORIGIN = 'http://127.0.0.1:9'
pnpm exec vite --config ../test-results/ui-tour-2026-11-10/kiosk-preview.config.mts --host 127.0.0.1 --port 5273 --strictPort
```

The local ignored Kiosk preview config uses shared Vite plugins without the fixed
5173 development gate/device proxy. This avoids modifying security boundaries or
reading device credentials; all browser APIs are intercepted, fallback port 9 is
unused. This configuration is solely a loopback fictional-data visual preview.
The actual app gate/proxy remains unchanged and is not tested by this preview.

In a third terminal:

```powershell
Set-Location D:\Projects\AutoPharm\frontend
$env:OWNER_PREVIEW = 'true'
node test-results/ui-tour-2026-11-10/capture.mjs preview hub 375
# Or: node test-results/ui-tour-2026-11-10/capture.mjs preview kiosk 1024
```

Edge opens the fixture session and pauses in Playwright Inspector. Resume to
continue/close; remove `OWNER_PREVIEW` for headless use. Ordinary URL navigation
does not install fixtures. Local harnesses/screenshots are not distributed by Git;
if removed, recreate them from the unchanged tests in `frontend/tests/` or review
the retained local PNGs. Stop only these temporary previews with Ctrl+C when done.

## Coverage and next work

H4/HI-profile and KI-profile covered. K6 remains open for the reduced-motion
correction. Auth/profile screens were traversed and exercised by browser regressions;
their complete visual state tours remain pending. All other Hub/Kiosk rows, Admin
content/dialog/chart/state rows and Advisor rendered rows remain unvisited in this
run. Admin navigation's previous completed coverage is retained. The remaining
insurance/QR placeholder icons and Advisor tab glyphs stay actionable in the finite
queue. No mobile label removal was justified; no behavior fix or Owner decision
is required. Both UI and engineering parent queues remain open.
