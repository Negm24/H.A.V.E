# Hub prescriptions and express pickup agreement

Approved implementation milestone, 15 November 2026.

## Customer prescriptions

Hub exposes My prescriptions from the dashboard. Current and Previous contain
authorized claimed records. Before claiming, the verified phone owner sees only
matching references and dates. An explicit claim attaches the record to the account.
Expired and revoked records can be claimed for historical viewing. The original
signed patient identity stays in the issuance snapshot. Customer display uses the
account identity. Conflicting ownership, a different/unverified phone and a dispute
deny a claim. Account creation months after issuance requires no further doctor visit.

Each detail shows the issuer, clinic, expiry, signed instructions and pack balances.
The customer selects a Kiosk, excludes medicines if desired and chooses pack counts.
One supply contains the doctor's authorized quantity. Refills permit further supplies
after the current supply has been dispensed. Stock and allowance holds are created
together when payment begins. An active uncertain payment keeps both holds.
Cancellation or confirmed expiry releases them. Dispensing counts against the
prescription in the same transaction as inventory consumption.

### Customer presentation — 15 November 2026

My prescriptions prioritizes opening a record and buying selected prescribed packs.
The detail guides the customer through choosing a collection Kiosk, selecting
medicines and reviewing the purchase. Signed instructions remain directly visible;
supporting pack/refill balances sit in an accessible disclosure. The available
prescription supply and stock at the selected Kiosk are distinct quantities. Prices
are labelled per pack. Stock restrictions and invalid quantities receive readable
guidance rather than relying on disabled controls alone.

Current/Previous views support keyboard navigation. Cards, selection, disclosures
and review use short, non-blocking transitions with a reduced-motion alternative.
Phone and Arabic layouts preserve the same actions and information. These are
presentation changes; claims, pack/refill authorization, immutable checkout and
uncertain-outcome recovery retain their existing rules.

Prescription selections have their own immutable checkout snapshot and leave the
ordinary Hub basket intact. Prices and stock are rechecked before reservation.
Repeated identical submissions reuse their order. Changed content using the same
identifier conflicts. A customer resumes or cancels an existing unpaid attempt
before creating another for the same machine. Paid contents are fixed. Eligible
cancellation before collection requests a full refund through the existing service.

If an included prescription is revoked, replaced, disputed or expired before
collection, stop the whole paid order and initiate its full refund. The worker
discovers these orders independently. Unknown provider outcomes stay subject to
the existing verification, reservation and recovery rules.

## Pickup pass and idle Kiosk

Any eligible paid customer collection order supports Show pickup code in Hub.
The code is an opaque bearer pass bound to the order, assigned device credentials
and customer credential generation. Store its hash server-side. It expires in
three minutes, bounded by the original order collection deadline. Replacement
invalidates earlier passes. Viewing or scanning never renews payment, collection
or customer-session deadlines.

The Kiosk accepts a QR reader configured as a keyboard wedge, including its Enter
terminator, while the attract screen is active. A Scan pickup code action also
offers code entry. Scanner hardware configuration and physical-phone readability
require manual acceptance with the intended equipment.

A valid scan presents the reference suffix and pack count with Collect order and
Not now. The backend rejects wrong machines, active or unknown sessions, maintenance,
disabled devices, revoked credentials, invalid orders and expired/replaced passes.
The confirmation holds machine access against new sessions and maintenance while
the pass remains active. A scan does not sign in or dispense.

Collect order invokes the existing idempotent simulated fulfilment service. A lost
response can be retried using the same pass. Not now invalidates the pass and keeps
the order under its original deadline. A fresh pass can be obtained from Hub.
Both branches offer Sign in and Finish. Sign in opens the normal PIN screen with
the canonical phone converted to the accepted local input form and the PIN empty.
The phone handoff lives only in memory and clears after use or session reset.

Confirmation expires with the pass. Completed/dismissed follow-up screens and the
manual scan-entry screen clear after sixty seconds. Finish clears them immediately.
The normal Kiosk customer-session policy governs a user who deliberately continues
to PIN sign-in. These timeouts are implementation defaults for privacy.

## Interfaces and stored records

- Customer claim/list/detail/checkout are under `/api/v1/hub/prescriptions/`.
- A paid order issues a pass through `POST /api/v1/hub/orders/{id}/pickup-pass/`.
- Device-authenticated scan, confirm and dismiss operations are under
  `/api/v1/terminals/orders/pickup/`. Codes travel in POST bodies.
- Additive migrations store prescription ownership/claim time/dispute state,
  prescription-to-order-line links and durable pickup passes.
- API types are generated from the validated schema. Account blocking or forced
  sign-out invalidates outstanding passes and releases their confirmation scope.

## Acceptance and operating boundaries

Concurrency tests cover purchases at different machines, repeated collection and
revocation racing with fulfilment. Browser tests cover claiming, partial selection,
paid QR rendering, Not now, uncertain collection recovery, PIN prefill and responsive
screens. An opt-in Django LiveServer fixture runs real Hub and Kiosk pages against
an isolated PostgreSQL test database and Redis prefix. Its provider adapter is
controlled, and its final order and stock are asserted before the database is removed.

Run the normal backend and browser suites as documented in the app guides. The
physical QR reader, phone screen scanning and a user-operated Kashier sandbox
transaction remain separate manual acceptance steps for this new workflow.


Update — 15 November 2026: Prescription medicines default to the full available
supply; choosing a Kiosk limits untouched defaults to its purchasable stock.
Explicit exclusions and entered quantities survive Kiosk changes; invalid quantities
require review rather than silently increasing a user choice. Kiosk selection uses
location cards with full name/address, an OpenStreetMap coordinate preview around
approximately 400 metres and a separate Google Maps link. Only public location
coordinates reach map providers; no prescription or account details are sent.
Cards collapse to the chosen destination with Change Kiosk available. Existing
payment review, expiry, reservations and uncertain checkout recovery stay intact.


Follow-up: Remove the supporting pack/refill disclosure from customer presentation;
retain the prominent available supply and signed instructions. Kiosk cards check the
owned prescription against each machine using existing authorized read APIs. Green
means full remaining quantities available, amber means partial purchasable stock,
and no purchasable medicines disables selection with a red right border and explicit
warning. Loading/failed reads do not claim no stock and cannot enable selection.
Checkout continues to revalidate actual stock and prescription entitlement.


When all listed Kiosks are confirmed unable to supply prescription medicines,
show a dismissible notice once per prescription visit with an OK action. Explain
that the customer may present the prescription at a nearby standard pharmacy,
where the pharmacist confirms availability and dispensing requirements. Unknown
or loading availability does not trigger this notice. Dismissal preserves the
prescription and current page and does not repeatedly interrupt the same visit.


Map cards include a purple, labelled Recenter Kiosk control. It restores the original
coordinate preview and zoom without changing the chosen machine or prescription
selection. The hosted OpenStreetMap footer is preserved; a later custom renderer
could simplify its extra links while retaining required map attribution.


## 2026-11-15 — nearest full-supply kiosk and custom maps

Prescription kiosk cards share one authenticated GET coverage snapshot. Stock queries
are grouped across machines; allowances are aggregated once. The recommendation
requires the complete remaining current supply under existing purchase rules.
The 16-second opt-in notification pauses while hovered/focused or the page is hidden.
Yes requests one device location; No, cancellation and timeout leave manual selection
available. Coordinates remain in page memory. Straight-line distance is calculated
on-device; it is not route distance or travel time. Missing evidence never becomes
a definitive nearest recommendation. Selecting a suggestion rechecks kiosk detail;
checkout still validates stock. Partial-only and no-stock outcomes stay distinct.

Maps now lazy-load Leaflet with a purple, coordinate-anchored pin, recenter and zoom
controls, and visible OSM contributor credit. Map tiles receive kiosk coordinates,
never the customer's location. Native browser cache and origin-only referrers apply.
Leaflet is a pinned Hub-only dependency; rebuild frontend images on a fresh setup.


## 2026-11-15 — paid prescription progress correction

Payment reserves allowance; collection consumes it. Current prescriptions with a paid
PENDING order display Paid · Awaiting collection and a prominent order/pickup link,
kiosk/address and collection deadline. Related order summaries are returned on owned
prescription reads without changing the existing order-ID list. No additional payment
or collection truth is inferred from prescription status.

Only remaining current-supply allowance enables shopping and stock discovery. If
every pack is already held in orders, hide the picker, nearest offer, purchase inputs
and shortage modal. Show held counts as packs in existing orders, rather than zero
availability suggesting a stock shortage. Partial orders retain their progress card
and allow shopping only for remaining lines. Existing collection/refill rules remain:
a fully dispensed prescription with no further allowance is FULFILLED/Previous; a
permitted refill keeps it Current. Cancellation releases held allowance normally.


2026-11-15 — Prescription status styling: Paid and Awaiting collection share one
rounded badge with separate green and amber/yellow segments in list, detail and
order progress. Fully dispensed is green; Expired is red. Refresh uses the official
Lucide refresh-cw SVG asset, with its bundled license, instead of custom geometry.
