# Hub My prescriptions — UI review and verification

15 November 2026. Scope: customer prescription list, detail and purchase review.
No backend contracts, authentication, prescription allowance, payment or pickup
rules changed. Existing work and live data were preserved.

## Review findings and changes

The initial phone/desktop review found five equally prominent balance values on
every medicine, unexplained disabled purchase controls before Kiosk selection,
unlabelled per-pack prices and silently disabled review for excessive quantities.

- Current/Previous cards now have clear opening actions, readable status labels,
  counts, recognisable icons and keyboard-operated tabs.
- Detail prioritises patient/doctor identity and a Kiosk → medicines → review path.
  Full selected location details wrap outside the native select and appear again
  in purchase review, so narrow phone controls cannot hide the destination.
- Signed instructions remain visible. Available supply is prominent; all supporting
  balances and refill guidance remain accessible in a closed-by-default disclosure.
  Prescription allowance and Kiosk stock stay distinct.
- Selected medicines, per-pack prices, stock restrictions and invalid quantities
  have explicit feedback. Stock shows an updating state during Kiosk changes.
- Cards, selection, disclosures and dialogs use short CSS transitions. Reduced
  motion removes motion. Phone controls use readable sizes and touch targets;
  totals keep the amount and EGP together in narrow Arabic layouts.

One subagent implemented the feature presentation, another independently reviewed
usability and source. The primary agent inspected screenshots, reviewed their work,
corrected progress/translation/narrow-screen details and ran acceptance.

## Evidence

- Hub typecheck and production build passed. The existing large-chunk Vite advisory
  remains; no dependency was added.
- 29 Hub unit checks passed. All 12 bilingual-resource checks passed after correcting
  singular-label interpolation parity: 41 affected unit/resource checks in total.
- All 15 Chromium prescription/pickup cases passed across the final suite and focused
  reruns. Coverage includes claiming, partial quantities, unavailable medicines,
  keyboard tabs/disclosures, limit feedback, uncertain checkout with identical retry
  payload, revoked read-only records, Kiosk-switch loading and reduced-motion Arabic.
- WebKit covered the same 15 cases. The initial run passed ten; five focused cases
  passed after correcting test assumptions about pointer focus, render timing and
  Arabic glyph height. Two initial interaction timeouts did not recur in that focused
  run or in three further repetitions each. No automatic product retry was added.
- Real frontend/backend acceptance passed against an isolated PostgreSQL database
  and Redis prefix: claim → partial selection → controlled provider confirmation →
  idle-Kiosk pickup. The backend asserted completion and exactly two packs removed,
  then destroyed the test database.
- Screenshots were inspected at 320/390px phones, 820px tablet and 1440px desktop,
  including Arabic, selection and the review dialog. No horizontal overflow was
  observed at those widths. Keyboard review dismissal returns focus to its opener.

Local review images are under `frontend/test-results/hub-prescriptions-ui-final/`:
`hub-prescriptions-list-1440.png`, `hub-prescriptions-list-390.png`,
`hub-prescription-1440.png`, `hub-prescription-selected-390.png`,
`hub-prescription-ar-320.png` and `hub-prescription-review-390.png`.
They use fictional records and are ignored generated artifacts.

## Review in the app

Open Hub → My prescriptions → a current prescription. Choose a Kiosk, select a
medicine and quantity, open Pack & refill details, then Review selection. Switch
language and repeat on a phone. Previous prescriptions remain readable without
purchase controls. Existing claims and real records remain unchanged.

WebKit emulation is not an actual iPhone/keyboard acceptance. Physical QR-reader
and user-operated Kashier checks remain the separate manual steps recorded in the
prescription/pickup readiness report; controlled success does not replace them.


## Default inclusion and location cards follow-up

Eligible packs now default included; chosen-machine stock bounds untouched defaults.
Explicit exclusions and typed quantities persist through location changes. Location
cards replace the native selector, using actual stored coordinates exposed through
additive optional API fields. OpenStreetMap previews cover an approximate 400-metre
bounding area; Google Maps opens independently with only the public coordinates.
The chosen card collapses with Change Kiosk available. No database migration or
live-data edit was required.

Verification: 27 affected backend tests plus one new coordinate-contract test passed;
41 Hub/resource unit checks passed; validated OpenAPI regenerated shared types;
Hub typecheck/build passed. All 16 Chromium regression cases passed after adapting
the picker helper to await loaded cards (one initial unrelated Kiosk timing failure
also passed on rerun). Six affected phone/RTL/checkout cases passed in WebKit.
A separate opt-in E2E_REAL_MAP=true phone check loaded the actual external map and
passed; real-map and controlled-map screenshots were visually inspected. Map
attribution wording differs from the original exact-link test assumption, which was
corrected to verify the provider's actual rendered attribution. External-provider
availability remains independent of prescription checkout.


## Purple pins and nearest full-supply kiosk — 2026-11-15

Implemented opt-in 16-second offer with timeout bar, pause on hover/focus/hidden,
location/search/error/cancel/result states and English-right/Arabic-left placement.
A single authenticated coverage read replaces per-machine detail reads. Grouped
allowance/stock queries remain constant as the fleet grows. Customer coordinates
are used only in memory for one straight-line distance pass. Partial, unknown,
maintenance/disabled and incomplete coordinates cannot win a recommendation.
Selection re-reads machine detail and reports changed availability.

Verification:
- 49 isolated backend prescription/catalogue tests passed, including bounded query
  count, agreement with purchase detail, reservation and maintenance checks.
- One additional API ownership/privacy test passed (50 backend checks total).
- Hub typecheck and production build passed; existing >500 kB chunk advisory remains.
- OpenAPI validation passed, shared types regenerated, no migration drift.
- 41 Hub/unit/translation tests passed.
- 24 full prescription/pickup browser regressions passed; two additional real-tile
  English/Arabic phone tests passed; two coverage-failure/missing-coordinate tests
  passed (28 browser checks total). This includes expiry, permission denial, late
  cancellation, shared-request counts, explicit selection, recenter and stock defaults.
- Inspected desktop and real-map Arabic phone screenshots. Visible OSM attribution
  retained; unused footer links removed with the hosted iframe replacement.
- Actual phone browser permission/accuracy acceptance remains manual; simulated
  browser coordinates establish app behavior, not real-world GPS accuracy.

No live business data, migrations, commits or pushes performed for this change.


## Paid prescription progress regression fix

Reproduced from read-only records: a paid, uncollected order held the entire current
supply, which incorrectly produced a no-stock modal. Shopping/coverage now require
positive remaining allowance. Paid pending orders show collection as the primary
next step in both list and detail; partial orders preserve remaining shopping.
Medicine counts distinguish held packs from available packs and dispensed supply.
Additive owned order summaries preserve the original order-ID contract.

21 prescription backend tests, 41 Hub/unit/translation checks and all 31 browser
regressions passed. Added tests cover paid-to-collected/fulfilled transitions,
full held supply without shortage, partial purchase and Previous/history behavior.
Hub typecheck/build, validated OpenAPI/types and migration drift checks passed.
Inspected the paid detail screenshot and corrected inherited primary-link text
contrast; targeted paid journey rerun verifies white text on the purple action.
Existing bundle-size advisory remains. Live data preserved; changes not pushed.


Status-color/icon polish: paid/collection segments use separate green/yellow states;
fulfilled uses green and expired red. Standard Lucide refresh asset includes its
license. Hub typecheck/build and three affected browser regressions passed.


Icon rendering follow-up: replaced refresh image-mask rendering with standard
Lucide inline SVG; shared CartButton uses official Lucide shopping-cart geometry,
centered within its existing button. Removed gradient/shorthand background hover
transition in favor of solid themed background-color. Both app typechecks/builds
passed. Four affected browser journeys passed (Hub cart, Terminal EN/AR cart,
prescription refresh); hover checks sample 12 animation frames, reject black
backgrounds/gradients and verify icon centering. Hub needed a dev-server restart
to invalidate cached shared package exports; final rerun passed.
