# Engineering maintenance coverage — 05:00 queue

Baseline: 10 November 2026, existing maintenance checkout, after the Advisor
integration. This queue is independent of [the UI tour](ui-coverage.md).
Checked rows mean only the explicitly described inspection was completed.
Source inspection and mocked tests do not establish browser or live acceptance.

## Finite coverage queue

For each journey row, inspect its backend service/API and frontend consumer,
relevant existing assertions, error/recovery paths and important missing coverage.
Record expected versus observed behavior for any reproduced defect. Run applicable
isolated checks before marking the whole row complete. Preserve deferred features.

- [x] E01 — Inventory implemented app routes and backend API families. Hub and
  Kiosk `src/app/routes.tsx`, Admin `src/app/App.tsx`, Advisor `src/app/App.tsx`,
  `backend/config/urls.py` and [UI source inventory](ui-coverage.md). Route groups
  map to E06–E15 below; redirects/guards remain part of each journey.
- [x] E02 — Initial hygiene candidate/reference inventory below; no deletions.
  This completes the named candidate pass, not repository-wide unused-code proof.
- [ ] E03 — Remaining unused imports/modules: inspect app entry points, package
  exports, Django discovery, config/build and dynamic references before removal.
- [x] E04 — Enumerate structural hotspots; initial session/transport review below.
  No refactor justified in the inspected code.
- [ ] E05 — Inspect the enumerated prescription/order/payment hotspots for small
  behavior-preserving opportunities; do not split files solely for their length.
- [ ] E06 — Hub login/signup/PIN recovery, profile, QR camera and server challenge.
- [ ] E07 — Kiosk attract/language/PIN/QR, idle/reset, maintenance and device boundary:
  frontend controller and backend transition inspected; frontend unit tests pass;
  backend integration prerequisite below prevents full completion.
- [ ] E08 — Hub/Kiosk terminal discovery, category/search/detail and basket
  revision/synchronization/availability.
- [ ] E09 — Checkout, saved cards, return continuation, uncertain outcomes,
  duplicate/idempotent requests and cancellation.
- [ ] E10 — Order history/detail, collection/expiry, receipts, refunds and retries.
- [ ] E11 — Admin login/recovery/session, doctor and customer support actions.
- [ ] E12 — Admin catalogue/images, external stock, fixed cabinet, batch expiry,
  Kiosk maintenance and guarded operations.
- [ ] E13 — Admin overview/financial calculations, technical/activity, telemetry,
  worker quiescence and internal host-agent API integration.
- [ ] E14 — Advisor registration/drafts/private evidence, MFA/recovery and approved
  clinic/profile/phone editing.
- [ ] E15 — Advisor patient lookup, structured/custom instructions, issue/history,
  ownership, revoke/replace, immutable snapshots and PDF.
- [x] E16 — All tracked bilingual JSON pairs: recursive key, nonempty-string and
  interpolation parity. Nine feature pairs plus two shared pairs passed.
- [ ] E17 — Translation call-site/dynamic-key use, error wording and accessibility
  across each app. Shared Field/Dialog source spot-check below; rendered findings
  belong in UI rows, not a duplicate cosmetic backlog.
- [x] E18 — Relative Markdown file-target pass outside dated verification reports;
  current design-index reset claim corrected. See exact limits below.
- [ ] E19 — Current guide commands/claims and anchor consistency against source;
  historical reports remain history. External URLs not checked.
- [x] E20 — Host-agent standalone fictional unit suite: all 16 assertions pass;
  actual service commands and external integration deliberately not exercised.
- [ ] E21 — Finish journey-level contract-gap review in E06–E15. Translation
  parity gap closed here; existing session assertions mapped below.

M1–M6 in [progress](progress.md) remain pending until their remaining subrows have
evidence or precise blockers. Continue independent rows while E07 is blocked.

## 10 November evidence and decisions

### Hygiene and code quality (E02/E04)

Candidate searches used tracked-file inventory and repository-wide `rg`, followed
by package/build/runtime reference inspection. Nothing was deleted:

| Candidate | Evidence and retention decision |
| --- | --- |
| `frontend/shared/src/ui/AppSurface.tsx`, `.app-surface`/`.kiosk-surface` CSS | No current app consumer found, but `frontend/shared/package.json` still exports `./ui`; deleting would change the package surface. Retain, including styles. |
| `backend/tools/admin_redesign_fixture.py` | Explicit isolated-test-database acceptance fixture and reversible fixture deactivation path. Legitimate test support; retain without executing. |
| `backend/tools/test_advisor_cleanup.py` | Django TestCase for the explicit cleanup tool, with fictional records and temporary backup. Not disposable application code; retain. Default `apps.*` suite labels do not establish this tool's coverage. |
| PDF Ruqah font, platform logo and frontend logo copy | `backend/apps/prescriptions/pdf.py` reads assets via Path; Advisor Letterhead imports its own copy. These are runtime/build references; retain. |
| Font licences and font packages | `frontend/tooling/vite.config.ts` emits OFL files using dynamic font names; shared CSS imports both families. Retain. |
| Migrations, design exports, old kiosk references, ignored media/evidence/database/backups | History, explicitly preserved reference material or private/runtime data. Not deletion candidates; no data contents inspected or changed. |

Source line-count inventory excluding generated types, migrations and tests found
NewPrescription (522), prescription services (439), order services (438), payment
services (371), Kashier services (330), Advisor History (314), observability views
(308), settings (304), registration drafts (286), SystemCharts (274), prescription
views (268) and InventoryPage (246). These are review targets, not defects.
Frontend typechecks found no type errors; this is not unused-import proof.

Inspected shared cookie-session lifecycle and HTTP transport plus Kiosk session
controller. Per-app lifecycle state and explicit API ownership are intentional;
unifying them risks changing deadlines, refresh or replay behavior. No cleanup
was justified in this slice. E05 remains pending for the larger components.

### Session/transport and contract tests (partial E07/E21)

Expected: Terminal reads must not renew idle time; login must retain its original
maximum; reset must discard late identity responses. Sensitive mutations must
not replay automatically. Observed: controller/cookie-session/transport tests
pass for those contracts, including QR reads, rotated tokens, offline logout,
late login/refresh and payment-continuation lifetime. Backend
`terminals/security/state.py` returns reads before timestamp/TTL updates; login
keeps `started_at` and clears guest basket state. `session_services.py` locks
start/activity and credential-sensitive login and returns the minimum remaining
deadline. Existing `test_sessions.py` and accounts
`test_customer_terminal_auth.py` assert expiry/read/login behavior.

No reproduced application defect or behavior-changing fix proposal in this slice.
This does not establish payment/dispense-at-expiry integration acceptance.

Backend prerequisite: the existing Windows `.venv` reports Django **6.1.2**,
whereas `backend/pyproject.toml` requires **>=5.2,<5.3**. No Django integration
tests were run in that environment, no dependencies changed and no live database
connected. A separate locked Python environment plus isolated PostgreSQL/Redis,
private/media roots and unique test namespaces is needed for E07 and subsequent
backend tests. Existing containers were not used as evidence. Next run can prepare
that environment within the existing checkout without touching live services.

### Language/error/accessibility (E16; partial E17)

Audited 11 English/Arabic pairs, 743 leaf keys per language: Advisor 255 + profile
22; Hub auth 92/catalogue 15/orders 110; Kiosk auth 32/dashboard 24/orders 89/session
33; shared common 4/catalogue 67. No missing/extra keys, blank strings or mismatched
interpolation fields. Language quality and every dynamic translation call remain
unverified. Admin intentionally remains English-only.

Existing shared tests checked only common/catalogue resource parity. Added
`frontend/shared/src/i18n/feature-resources.test.ts`: 10 tests cover the nine
feature pairs, nested keys, nonempty strings, interpolation and app discovery.
This protects existing bilingual requirements without changing copy or runtime.
Attempts: 1/2; passed. Commit `41003b6`.

HTTP source and tests retain generic errors for proxy HTML/non-JSON/network
failures, Retry-After and no mutation replay. Shared Field links labels/errors
through htmlFor/aria-describedby; Dialog has a name, modal role, button focus loop
and focus restoration. This is a source spot-check only; disabled controls,
non-button dialog contents, screen-reader behavior, contrast and all app-specific
errors remain E17/UI coverage. No rendered accessibility acceptance claimed.

### Documentation (E18)

Checked 25 tracked Markdown files outside `docs/verification/`: 82 relative
file-link targets resolve. New design-index links also resolve. This lightweight
scan excludes external URLs, fragments, HTML links and reference-style Markdown.
It does not certify every command/claim. Historical dated verification reports
were not rewritten.

Current design index claimed the backend was empty. Backend URL families and the
root checkpoint demonstrate implemented auth, catalogue/cart, purchases, Owner
operations and Advisor issuance. Retained the reset as a historical checkpoint
and linked current implementation/code map. Attempts: 1/2; passed. Commit
`1949641`. No diagram, requirement or design agreement changed.

### Fresh verification and execution restrictions

- This checkout's `pnpm check`: five workspace typechecks, **156 tests / 31 files**,
  all four production builds passed, exit 0. Existing >500 kB chunk advisories
  persist; no dependency, threshold or test expectation changed.
- Initial sandbox frontend run stalled in proxy tests; a single-worker diagnostic
  showed loopback-dependent failures. Cancelled those owned executions. Host-side
  execution with isolated checkout-local TEMP/TMP completed unchanged assertions.
  Local ignored logs: `development/maintenance-2026-11-10-frontend.local.txt`,
  `maintenance-2026-11-10-unit.local.txt`,
  `maintenance-2026-11-10-frontend-host.local.txt`.
- `node --test infrastructure/host-agent/agent.test.mjs`: **16/16 passed** after
  moving TEMP/TMP inside the checkout. Initial 15/16 result was an EPERM atomic
  rename in sandbox TEMP; same journal test passes with writable temporary files.
  Docker/API calls are mocked. No services were controlled.
- Temporary checkout-local test/cache directory removed after checks. No browser,
  visual, backend integration, provider, physical-device or external-link checks
  claimed. No UI code changed; no screenshots or UI preview needed for these edits.
- Reproduce source checks from `D:/Projects/AutoPharm`: `cd frontend; pnpm check`
  (run as separate PowerShell commands); root `node --test
  infrastructure/host-agent/agent.test.mjs`. On restricted Windows sessions, point
  TEMP/TMP to a fresh writable test directory. No Compose startup/migration required.

Milestone: finite engineering queue, session/transport investigation, hygiene and
structural inventory, complete resource parity with regression protection, link
scan and corrected current-status claim. All rendered screens remain unvisited
by this run. E06/E08–E15 and broader E03/E05/E17/E19/E21 remain pending; E07 has
the precise backend prerequisite above. No Owner decision or behavior proposal.
