# Terminal My prescriptions — 15 November 2026



## Terminal My prescriptions — 15 November 2026

The signed-in dashboard now opens Current/Previous prescriptions. Guest entry retains
its two existing choices. Explicit verified-phone claiming is available at the Terminal;
only references/dates appear before claim. All stock reads bind to the authenticated
machine. No fleet maps or location recommendation is shown.

The fixed 1024×600 workspace has an independently scrolling medicine list and a
persistent total/review sidebar. Available packs default included up to stock,
remaining current-supply allowance and purchase caps. Touch steppers allow exclusions
and smaller quantities. Instructions and supply balances open on demand.
Review preserves selections and offers receipt preferences in the review area.
Paid orders lead to existing order/collection screens; held packs never become a
stock-shortage claim. Fully dispensed is green; expired/revoked are red; paid/awaiting
collection share a green/amber segmented badge. Icons use licensed Lucide components.

Terminal-authenticated list/detail/claim endpoints live under
/api/v1/terminals/prescriptions/. POST
/api/v1/terminals/orders/prescriptions/{id}/checkout/ uses the existing hosted
payment return and scoped receipt cookie. It reserves prescription allowances and
inventory together, leaves the ordinary basket intact, and enforces saved-card
eligibility. Unknown outcomes retry the same immutable action. Definitive conflicts
reload current quantities for review. Existing session-bound dispensing and expired-
session collection fallback apply. No database migration is introduced.

Prescription pages clear the session after 60 seconds without meaningful interaction.
Polling does not renew this privacy timer. Clinical content and attempts remain in
memory and late responses are discarded after leaving or resetting.


## Acceptance evidence

- 32 proxy, order presentation, checkout attempt, collection summary and session
  unit tests passed.
- 51 standard browser regressions passed across Terminal orders, Terminal
  prescriptions, Hub prescriptions and express pickup. No skipped cases in that run.
- English/Arabic 1024×600 selection and review screenshots were inspected.
  Receipt preferences sit in the review list so the total, Pay and Back stay visible.
- Controlled live browser acceptance passed against Django's separate test database
  and isolated Redis prefix. It used real Terminal sign-in, explicit claim, stock
  read, quantity change, checkout, scoped payment result and a Hub balance read.
  A controlled provider confirmed payment. Backend assertions confirmed COMPLETED,
  two dispensed packs, stock 12→10 and one remaining pack in the current supply.
  The test database and fixture Redis keys were cleaned afterward.
- Existing migration-drift check reported no changes. Shared types were generated
  from the validated schema; Hub typecheck passed.
- Physical dispensing/printing and a user-operated Kashier sandbox transaction
  remain manual acceptance steps. Existing user-verified hardware checks do not
  establish this new prescription workflow.

- Final backend regression run passed all 40 affected tests. Final Terminal
  typecheck/production build passed. OpenAPI validated with zero warnings/errors.
  Vite retains its existing advisory for a bundle larger than 500 kB.
- The final three Terminal browser cases also passed after expiry-label and
  screenshot refinements, including a fully visible Pay action in both languages.
  Screenshots are retained locally under frontend/test-results/terminal-rx-*.png.


### Paid and held supply presentation — 15 November 2026

When the entire current supply is already held in orders, prescription detail
uses a read-only full-width layout. Show held medicine quantities and existing
order/collection actions, with instructions available on demand. Hide purchase
checkboxes, current catalogue prices, quantity steppers and the zero-value selection
sidebar. Order details remain the source for the immutable purchased items and prices.
With a partly ordered supply, only remaining-allowance lines show shopping controls;
held lines stay readable alongside their order action.
