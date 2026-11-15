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
