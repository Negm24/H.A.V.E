# Terminal review verification — 18 November 2026

## Payment authorization

The focused Codex Security follow-up scan
`4cfbcdbf-1583-40da-b83c-6d1733bcddb6` records both original findings as fixed
and reviews the new history access checks. It used a frozen source snapshot of
the relevant Terminal and backend paths.

- The worker checks the current credential generation and account eligibility
  under the same user lock used by PIN reset. The concurrency regression holds
  that lock during a reset and checks the paid collection fallback with zero
  stock dispensed. Two valid concurrent workers complete one dispense.
- The payment PIN regression checks separate kiosk source limits, continued
  account protection, and the rate-limit response. Chromium covers guest
  extensions, signed-in keypad entry, Arabic-Indic digits, invalid PIN,
  connection failure, rate limiting, and cancelling the existing checkout.
- The isolated Django and Chromium prescription acceptance used a real Terminal
  login, claim, hosted checkout, and payment result with a controlled provider.
  Django verified the completed order and stock decrease from 12 to 10. Hub
  reported two packs dispensed and one remaining.

## History and recovery

- A one-row order history response was 581 bytes. A 20-row page from 221 orders
  was 11,202 bytes. Both used five database queries including authentication
  and middleware.
- Current prescription history was 422 bytes and five database queries before
  and after adding 121 historical rows. A 20-row Previous page was 7,583 bytes.
  The unclaimed response with one reference was 220 bytes.
- The proxy regression checks that only the approved pagination and view
  parameters reach the history routes. Django checks customer and machine
  scope, including removal of revoked prescriptions from ready-to-collect reads.
- Chromium exercises initial catalogue failure, recovery using the last
  confirmed medicine details, and reconnect with a device request held open.
  The reconnect issues exactly one follow-up without customer session traffic.
- The Terminal browser suite passed 73 controlled cases with four opt-in checks
  skipped. The isolated prescription browser and backend assertions above were
  run separately. Three scanner fixture scenarios passed, including the Arabic
  pickup-to-sign-in handoff.
- Dashboard and collapsed search captures from both languages are in
  `frontend/test-results/kiosk-dashboard-{en,ar}.png` and
  `frontend/test-results/kiosk-search-collapsed-{en,ar}.png`. The review used
  1024 × 600 and checked keyboard entry and reduced-motion search.
- Frontend unit and proxy suites passed 162 tests. The Terminal TypeScript and
  production build passed. OpenAPI validation and the generated-type comparison
  passed.
- The 445-case Django run exposed a history fixture and a route-order contract
  failure. The final focused run passed 49 tests covering both corrections,
  payment concurrency, throttling, and Terminal history.

Kashier sandbox and physical scanner, printer, and dispenser checks require a
field run. The browser suite uses controlled payment and scanner fixtures.
