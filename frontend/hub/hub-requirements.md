# H.A.V.E Hub requirements

Hub checkout, order history, and saved payment methods use the configured
Kashier sandbox without a test-mode banner. Card entry takes place on Kashier.
Payment methods shows the provider’s cardholder name, last four digits and expiry.
The signed-in customer can confirm removal of a saved card. The backend matches
the card ID against the customer’s current Kashier list and deletes the selected
token. If confirmation is unavailable, Hub asks the customer to reload the list.

My Profile groups the account header, Order history and Payment methods,
read-only personal details with Refresh, and Security, Settings, and Privacy
& data accordions. Change PIN, device View, appearance, preferred kiosk, and
collection reminder controls are disabled mockups. Privacy & data is empty.
All accordions start closed. Their height animates as they open and close,
moving the sections below smoothly. Reduced motion uses immediate expansion.
Phone and email labels show icons based on their respective verification
timestamps from the customer profile API.
The profile omits kiosk sign-in, language settings and receipt preferences.
The shared header offers language switching and sign-out on My Profile.
The header's Account ID pill displays the ID and a copy icon. Pressing the pill
copies the signed-in customer's ID and briefly changes the icon to a checkmark.
The decorative particles gather around a cursor or touch point within the profile
header. The watermark reacts to pointer movement and scrolling anywhere on
My Profile, then settles back at the vertical center. Reduced motion uses a
still background, and the animation pauses outside the viewport or in a hidden tab.

Whole-app maintenance is controlled in Admin. Existing checkouts can reach their
verified result within their payment deadline. A short confirmation window lets the
customer read the result. New checkouts pause, and the gateway continues routing
Kashier returns and webhooks. If a read fails with an order already visible, Hub
shows the shared cracked-logo dialog and retries that read independently.

Updated: 2026-11-10 (profile icon). Dashboard My profile uses a decorative person
SVG instead of a target glyph. Keep its localized visible label and the existing
portrait unpaid-warning replacement, colors, counts, layout and actions.

Updated: 2026-11-07 (measurement refinement). Scheduled catalogue/cart/order and
collection-Terminal reads carry a fixed GET-only background marker. They remain
normal authenticated requests but do not contribute journey latency/error totals.
Initial loads and explicit manual refreshes remain measured. The marker never
changes authorization, polling cadence, basket lifetime or session deadlines.

Updated: 2026-11-07 (Admin integration). Maintenance machines remain visible with
disabled selection and bilingual maintenance/collection-paused wording. Backend
checkout/resumption guards recheck availability; payment truth, saved baskets and
original collection/expiry/refund deadlines remain. Shared anonymous allowlisted
telemetry measures document Web Vitals separately from explicit screen-data-ready
durations and feature event totals, without entered/search/clinical/credential or
persistent identity data. Monitoring never renews authentication or cart deadlines.

Updated: 2026-11-06 (QR login). This supersedes the historical manual approval UI.
Scanning a valid Terminal QR automatically sends the existing approval request
once; no confirmation/rejection tap is shown. Pre-scan copy explains kiosk access.
Only server-confirmed Terminal completion is success. Uncertain approval uses
status reads, never mutation replay; invalid scans do not approve. Camera cleanup,
expiry, family/device/session checks and original Terminal deadlines are preserved.

Updated: 2026-10-17 (bug fixes). Hub baskets remain independent of Terminal
sessions. Successful Terminal PIN/QR login now discards guest items and starts an
empty customer basket; this changes no saved Hub basket or authentication deadline.

Updated: 2026-10-15. Browse medicines now works for authenticated customers: responsive categories/products/details, bilingual search with native keyboard, sorting, image fallbacks, stock badges, cart review and help skeleton. No Terminal picker: stock is network-wide, advisory and timestamped, refreshed every 15 seconds while visible without overlapping reads. Common presentation/search/translations are shared with kiosk; app layouts and session state remain separate.

Updated: 2026-10-15. One saved versioned Redis cart belongs to each customer and is shared with signed-in Terminals. Actual changes renew one-day expiry (`CART_DATA_EXPIRY=86400`); reads, unchanged submissions and login do not. Sign-out/account change clears browser identity/drafts/pending work but preserves server-side basket. Stale mutations reload and require repeating the action, never automatic replay. Redis failure shows cart unavailable separately while catalogue remains usable. Terminal login immediately compares nonempty guest/saved baskets, showing dates, names/quantities and totals before an explicit choice; no silent merging or clamping.

Updated: 2026-10-15. Future requirement only: purchase in Hub → paid order in signed-in Terminal My Profile → Order History → collection guarded by ownership/payment/stock/duplicate protection. No payment, order creation, collection endpoints or fake purchased records exist. Checkout, insurance and Order History remain disabled. The dated updates here supersede historical authentication-only scope notes below.

Updated: 2026-10-16. Both dedicated test Terminals now hold 31 Egypt-market
medicine/supply product identities in 10 categories with independent test stock.
Hub automatically aggregates their eligible quantities through its existing APIs.
Prices, stock, batches and expiry are synthetic prototype data, not live pharmacy
data. No dosing advice is supplied. Old demo assignments are disabled without
deleting saved carts; their lines may show unavailable until manually removed.

Updated: 2026-10-17. The current purchase increment supersedes the shared-cart and
future-purchase updates above: choose a collection Terminal before browsing, keep
one saved Hub basket per customer and machine, use Kashier test checkout, and view
owned orders/collection deadlines. Terminal baskets are independent session state.
See the latest Hub purchase/cart decisions below and backend/AUTH_GUIDE.md.

This file contains the complete project requirements snapshot below, followed by
Hub-specific decisions. Read it together with ../CODEX-Increment-3.md and the current
backend schema. Update this snapshot whenever the root requirements change; update
the Hub decisions whenever Hub behavior/design changes. The approved Hub increment
and live backend contract take precedence over obsolete prototype descriptions.

## Complete project requirements snapshot

<!-- BEGIN PROJECT REQUIREMENTS SNAPSHOT: 01-requirements.md -->

# H.A.V.E — Requirements Specification

**Prescription purchase and pickup agreement — 2026-11-15:** Hub customers explicitly claim prescriptions using the exact verified phone, including prescriptions issued before registration. Current/previous records retain signed instructions and expose purchase balances. Customers select or exclude medicine lines and choose pack counts before payment. Paid orders have fixed contents and support eligible cancellation/refund before collection. The Hub order page puts time left to collect and the pickup action before the assigned kiosk map and purchase summary. Customers generate a three-minute, order-and-machine-bound pickup QR for eligible paid collection orders. An idle Kiosk reader scans the phone, asks Collect order or Not now, and offers optional normal PIN sign-in afterward. The code grants collection authority only. Existing payment and collection deadlines remain authoritative. See docs/hub-prescriptions-pickup-contract.md.

**Advisor v1 agreement — 2026-11-08:** An approved doctor sees the patient physically at a clinic or hospital and uses Advisor to identify them, issue a structured prescription, find/revoke/correct their own issued records, and optionally download a formal A4 clinic-branded PDF. Eligible reviewed academic catalogue Rx and OTC products may be included. Issuance ends this milestone. Customer claiming, Hub/Kiosk prescription purchasing, partial fulfilment and collection follow separately. Advisor is bilingual/RTL. PDFs use bilingual labels, English medicine details, verbatim doctor-authored instructions and one blank signature space at the physical bottom left of the final page. Logo and letterhead details are snapshotted at issuance.

**Advisor structured instructions — 2026-11-08:** Each medicine supports structured directions, custom verbatim text, or explicit no instructions recorded. Structured directions separate amount per dose, specific Cairo daily times / hourly intervals / daily frequency / selected meals / once only / as-needed use, food relation, treatment duration, and optional notes. As-needed use records a reason, minimum interval and maximum doses per 24 hours. Dose units are fixed from the stored catalogue dosage form, never manually entered or clinically calculated; unknown forms use custom instructions. Treatment duration is distinct from prescription validity. Persist signed dosage snapshots and bilingual rendered directions; preserve historical prescriptions unchanged.

**Advisor prescription header — 2026-11-08:** The PDF header uses fixed three-column layout: clinic logo above English/Arabic Dr. display names and clinic name in the centre, English professional details on the left, and Arabic professional details in bundled Ruqah on the right. Optional bilingual letterhead fields are authored by the doctor, snapshotted on issuance, and never automatically translated; registered text is the legacy fallback. Remove the old top-left AutoPharm/reference label; retain body reference, multipage traceability and final-page bottom-left signature. Use the official AutoPharm image logo from docs/Logos/AutoPharm logo.png in the upper-right header, above the Arabic details. Both languages appear together in each PDF; do not create separate language PDFs or replace the image logo with a text wordmark. New Advisor registrations ask for medical school/university graduated from; existing unknown values remain blank, overseas institutions are supported, Owner review can view the field, and rejection erases it. Institution text does not establish prescribing authority.

**Future idea — Hub medication reminders and tracking, design pending (2026-11-08):** Customers should be able to view their safely claimed prescriptions, receive medication reminders, and track their own medication-taking records. Reuse persisted structured prescription instructions and immutable signed snapshots. Consent/notification permissions, timezone and start-date handling, as-needed/one-time schedules, taken/skipped/snoozed states, correction/revocation and treatment changes require a separate design agreement. A reminder or self-reported taken record is not proof of ingestion. Do not infer patient ownership solely from a matching phone or implement reminders in this Advisor change. Prescription validity and treatment duration remain distinct.

**Future idea — remote consultations, design pending:** Patients may eventually request remote care through Hub from a chosen or available doctor, answer follow-up questions, and receive advice, a prescription or an in-person referral. Assignment, privacy, clinical eligibility, consent, response expectations and escalation policies require a separate approved design. This idea is outside Advisor v1 implementation.

**Inventory expiry decision — 2026-11-07:** Any expired on-hand batch blocks its entire machine slot for customer availability, checkout and collection, including other fresh batches in that slot. Inventory shows a red border/exclamation for expired packs and yellow for packs expiring within 0–30 Cairo calendar days. Packs remain date-eligible through their expiry date. Owner resolution requires audited confirmation of physical removal; expired packs return to external inventory under their original batch and remain excluded from loading. Active reservations and uncertain dispensing cannot be overridden. Empty expired stock rows do not block; clearing expired packs preserves manual slot enable settings.

**Bug-fix update — 2026-10-17:** Successful PIN/QR Terminal sign-in discards the guest basket and starts an empty customer basket without restarting the session's maximum clock. Hub baskets remain independent. Confirmed provider field-validation rejections release unpaid allocations; unknown/duplicate/timeout outcomes remain subject to reconciliation. No public-to-local payment-return bridge is implemented.

**Implementation checkpoint — 2026-10-15:** Terminal browse/search/details now use PostgreSQL catalogue and inventory tables. Guest/customer carts are temporary Redis session state; EGP totals include no added tax. Catalogue panels may scroll within the fixed screen. Image storage, guidance, checkout, insurance application and dispensing remain deferred. Cart additions do not reserve/decrement stock: FR-27 is not implemented by this increment. The development seed command creates clearly labelled samples; normal API responses have no mock-JSON fallback.

**Shared-cart update — 2026-10-15 (supersedes the cart ownership above):** Hub now browses network-wide advisory availability without selecting a Terminal. Each customer has one Redis cart shared with Hub and signed-in Terminals, expiring one day after its last actual change (`CART_DATA_EXPIRY=86400`). Guest carts remain temporary. Sign-out/session expiry clears local identity and guest data, not the saved customer cart. Stock reservations, purchasing, paid orders and Terminal collection remain future work; no additional PostgreSQL tables or migrations are introduced by this update.

**Version** 0.8 · **Market:** Egypt (academic scope) · **Scope:** three frontend applications—H.A.V.E Terminal, H.A.V.E Advisor, and H.A.V.E Hub—connected to one central backend, plus secured owner-only doctor-approval endpoints in the backend. H.A.V.E means **Health Access & Vending Everywhere**. AutoPharm remains the project/repository name. Hardware selection, enclosure, and robotics are out of scope except where Terminal must talk to them.

---

**Purchasing update — 2026-10-17 (current checkpoint):** Kashier test checkout, reservations, owned orders, simulated fulfilment, receipts and refund work are implemented. Hub selects a collection Terminal before browsing and has a separate basket per customer and machine. Every Terminal basket is session-only; carts are no longer shared. These rules supersede the two historical checkpoints above. Provider card capture/saving/refunds and inbox delivery still require manual sandbox acceptance; see backend/AUTH_GUIDE.md.

## 0. Decisions

### 0.1 Resolved

| #   | Decision                  | Resolution                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-1 | Identity primitive        | **Mobile number + 4-digit PIN.** Verification by SMS one-time code. Fastest thing to enter on a wall-mounted terminal.                                                                                                                                                                                                                                                                                                                                                                                                 |
| D-2 | Target market             | **Egypt.** Currency EGP, Arabic primary with English secondary, Egyptian regulatory regime throughout.                                                                                                                                                                                                                                                                                                                                                                                                                 |
| D-7 | Guest proof of purchase | Every guest supplies receipt email before payment and requests printing. Printing is explicitly simulated until hardware integration; an on-screen order-scoped receipt is also available. |
| D-3 | Receipt delivery | Immutable receipts for all paid orders, mandatory email with durable retries, account history for signed-in customers. Terminal customers choose Print or Go green; guest printing request is mandatory. Printer hardware and ETA submission remain future work. |
| D-5 | Prescription source model | **Independent H.A.V.E Advisor doctor app.** Doctors issue structured prescriptions through the central backend, including before a customer account exists. Doctor signup creates a pending account. The project owner reviews and approves or rejects it through secured owner-only backend endpoints; approval activates it directly, without an owner-shared activation code. Rejection emails the applicant and erases the application's personal data, keeping keyed hashes of the phone and email, the decision, and a rejection counter; a rejected doctor may sign up again until the third rejection (FR-82e to FR-82g). No clinical-assistant role or prescription draft workflow. Controlled/narcotic medicines are excluded. |
| D-4 | Guidance engine           | **Deterministic guidance service with versioned configuration files.** Product records carry symptom tags for matching. Questions, safety rules, red-flag outcomes, ranking, and bilingual explanations live in reviewed application configuration, not dedicated guidance database tables. No model, LLM, training, or generated recommendations. Product tags alone never bypass safety screening. |
| D-6 | Insurance simulation      | **Simple customer insurance activation.** An activation selects covered products, an expiry date, a configurable coverage percentage (default 75%), and a maximum number of uses per calendar month. The backend checks eligibility and calculates the discount locally. No insurer gateway, plan catalogue, or separate claim-submission workflow is required. |

### 0.2 Implementation scope — graduation project

This is an academic project and will not be operated commercially. Requirements are therefore tiered:

| Tier         | Meaning                                                                                   | Applies to                                                                        |
| ------------ | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| **BUILD**    | Implemented in code and demonstrable                                                      | Everything in §2, §3, §4 unless noted                                             |
| **DOCUMENT** | Analysed and written up, not implemented                                                  | §5 regulatory and privacy requirements                                            |
| **SIMULATE** | Real logic, stubbed endpoint — the thing the endpoint would receive is genuinely produced | Payment (including provider-backed saved methods), dispensing hardware, SMS gateway, ETA submission; insurance is a local mock calculation |

The receipt printer is real hardware and cheap, so it is BUILD rather than SIMULATE. Keep the print path behind an interface so the system still runs end-to-end if the printer is unavailable on demo day — a hardware failure in front of examiners should degrade to on-screen, not crash the flow.

The ETA e-receipt is the clearest example of SIMULATE done properly: the document structure, field set, digital signature, UUID and verification QR are all generated for real; only the HTTP call to the Tax Authority is mocked. A stub that returns `{"status":"ok"}` without building the document teaches nothing and demos nothing.

§5 is retained deliberately: a graduation project that identifies the legal constraints on its own product and explains why it cannot lawfully operate as-is demonstrates more engineering maturity than one that ignores them. **Write it up, present it, do not build to it.** Where a regulatory requirement is cheap to honour anyway (audit logging, data minimisation, PIN hashing), build it — it costs nothing and strengthens the demo.

### 0.3 Decision status

D-4 and D-6 are resolved above. Exact fictional insurance percentages and product exclusions are configurable demo data, not an external-integration dependency.

---

## 1. Context and actors

**System boundary.** Three independent frontends use one central backend: **H.A.V.E Terminal** runs on a 1024×600 kiosk touchscreen, **H.A.V.E Advisor** is the doctor web app, and **H.A.V.E Hub** is the customer app usable from home. The frontends communicate through the backend, never directly with one another. A fourth frontend, **H.A.V.E Operation**, is only an idea on standby; it is not part of this build.

| Actor                  | Interaction                                                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Guest customer         | Walks up, browses, uses symptom guidance, buys OTC, leaves. No account. Majority of traffic.                       |
| Account holder         | Signs up through Hub only; uses Hub or Terminal to access claimed prescriptions, saved insurance, and order history. |
| Prescribing doctor     | Uses Advisor to issue or revoke a structured prescription addressed to a patient's phone, even before an account exists. |
| Project owner / approver | Uses secured, owner-only backend endpoints to review pending doctor applications, including how many times an applicant was previously rejected, and to approve or reject them. Receives application notifications at a configured email address. |
| Operator / back office | Initially manages catalogue, pricing, planogram, and stock through controlled backend/database procedures; no Operation app yet. |
| Payment provider mock  | Simulated digital payment authorisation and capture; no physical card reader.                                      |
| Email service          | Transactional delivery of codes and receipts.                                                                      |

---

## 2. Functional requirements

### 2.1 Session lifecycle

- **FR-1** The terminal shall display an attract screen when idle and begin a session on first touch.
- **FR-2** Each session shall be anonymous by default; no identity is required to start.
- **FR-3** The app shall maintain an inactivity timer, warn the user before expiry, and allow extension.
- **FR-3a** Terminal inactivity shall expire the session after 240 seconds without meaningful user interaction. The backend shall also enforce a non-extendable 15-minute maximum from session start, not displayed as a countdown. Polling, heartbeat, `/me/`, or silent token refresh shall not count as user activity or extend this maximum. Customer login does not restart the guest session's absolute clock. FR-7 governs safe handling of an in-flight payment or dispense at expiry.
- **FR-4** Terminal reset/expiry/completion clears its session basket, identity and drafts. Hub's independent customer-and-machine basket survives Hub sign-out until one-day expiry. No Terminal cart is shared.
- **FR-5** A session shall never be resumable by the next person at the terminal.
- **FR-6** The app shall expose a Cancel / Start Over action from every in-session screen.
- **FR-7** Session termination during an in-flight payment or dispense shall be blocked until that operation reaches a terminal state.

### 2.2 Language

- **FR-8** The app shall support Arabic and English, non-switchable, decided by user initially.
- **FR-8a** Language shall be chosen explicitly by the user as the **first step of every session**, immediately after the attract screen — two equal side-by-side choices, ATM-style. No language is pre-selected and no default is assumed.
- **FR-9** All layouts shall mirror correctly for RTL.
- **FR-10** Product names, categories, dosage instructions, and warnings shall be stored and displayed in both languages.
- **FR-11** Numerals shall follow the selected locale convention (the design uses Arabic-Indic digits in the Arabic views).

### 2.3 Browse, search, product detail

- **FR-12** Browsing by category shall be the primary discovery path; any stocked item shall be reachable within two taps from the main menu.
- **FR-13** The app shall provide search across both languages, including partial matches, common misspellings, brand and generic names, and active ingredient.
- **FR-14** Search and browse shall show only items physically stocked in _this_ terminal.
- **FR-15** Prescription-only items shall be clearly badged and shall not be addable to the cart without a validated prescription.
- **FR-16** Product detail shall present price, active ingredient, dosage form, pack size, usage instructions, warnings, and stock status.
- **FR-17** Live stock levels shall be reflected in the UI; an item that goes out of stock mid-session shall be surfaced before checkout, not after payment.

### 2.4 Symptom guidance

- **FR-18** The app shall offer a guided, stepwise symptom flow available to guests without an account.
- **FR-19** The flow shall collect symptom, duration, and severity at minimum, and shall screen for red-flag conditions.
- **FR-20** On detecting a red flag (severe symptoms, long duration, pregnancy, paediatric age, chronic conditions, drug interactions), the app shall stop recommending and route to a pharmacist or emergency guidance.
- **FR-21** Recommendations shall be limited to OTC items stocked in this terminal, ranked, each with a plain-language rationale.
- **FR-21a** A deterministic guidance service shall use product symptom tags and reviewed rules to return ranked eligible products with a one-sentence explanation. No model, LLM, training, or generated recommendation is permitted. Symptom tags are discovery metadata, not a claim that a product cures a condition.
- **FR-21b** Questions, branches, safety rules, ranking, and bilingual explanations shall live in versioned application configuration files and be available offline alongside the catalogue. No dedicated guidance database tables are required. Results shall be filtered against terminal stock and safety restrictions; red flags return escalation rather than products. Personal symptom answers shall not be retained beyond FR-24.
- **FR-22** A medical disclaimer shall be displayed on every recommendation screen.
- **FR-23** The app shall never state or imply a diagnosis.
- **FR-24** Symptom inputs shall be treated as health data and discarded at session end. If retained for analytics, they shall be irreversibly anonymised.

### 2.5 Cart

- **FR-25** Users shall add, remove, and change quantities of items.
- **FR-26** Quantity shall be capped per item by stock level and by any regulatory maximum.
- **FR-27** Reserve stock atomically at checkout, not cart add. Unpaid checkout has a 15-minute window; uncertain payments retain allocations until reconciled. Paid Hub reservations last until collection or the fixed 24-hour deadline. Reservations reduce availability, not physical stock.
- **FR-28** The cart shall show a running total, itemised, before any payment step.
- **FR-28a** One saved Redis basket belongs to each customer and Terminal, shared by Hub and that physical Kiosk. Actual changes renew one-day expiry (CART_DATA_EXPIRY=86400); reads, login and unchanged writes do not. Customer logout/reset/session expiry clears local access, not this saved basket. Guest baskets remain temporary session state; reset, expiry and replacement destroy them.
- **FR-28b** PostgreSQL supplies prices and exact-decimal EGP totals. Both apps use the selected machine's available stock minus reservations. NULL per-order cap means stock-only; explicit limits and prescription restrictions remain enforced. Problematic lines stay visible/removable. Cart adds do not reserve stock.
- **FR-28c** Versioned atomic writes detect concurrent changes to a basket. Stale mutations conflict; reload and ask the user to repeat their choice, never automatically replay it.
- **FR-28d** Successful PIN/QR login discards the guest basket, rotates its token, and loads the customer's saved basket for that machine without restarting authentication deadlines. Failed login preserves guest items. Never adopt or merge legacy session baskets into saved baskets; no comparison chooser is required.
- **FR-28e** Check basket versions every two seconds while visible and on focus; reload changed data without retrying a mutation. Refresh stock every 15 seconds. Distinguish unavailable cart service from an empty basket; ignore old identity/session responses. Starting or failing checkout never deletes the basket. Paid cleanup clears only the exact purchased basket version; newer edits remain with an explanation.

### 2.6 Identity and accounts

- **FR-29** Terminal sign-in shall be requested only at the point it is needed: prescriptions, saved insurance, order history, or saved payment. Hub may offer sign-in when the customer opens the app.
- **FR-30** Sign-in shall use **mobile number + 4-digit PIN**, entered on a numeric keypad with masked PIN entry.
- **FR-30a** Mobile numbers shall be validated against Egyptian numbering (11-digit national format, 010/011/012/015 prefixes) and stored in a single canonical form (E.164) regardless of how the user types them.
- **FR-31** Sign-up shall be available only through Hub, from the customer's own device; Terminal does not offer sign-up. Sign-up shall verify control of the mobile number via an SMS one-time code and then control of the email address via an emailed one-time code, submitted one after the other to the same verification step, before the account is created in the central backend. The same two-step verification applies to doctor signup in Advisor.
- **FR-31a** Customer and doctor accounts shall be distinct. A doctor who wishes to shop shall create a separate customer account. Readable primary keys use `HAV-C887-000000000001` / `HAV-D887-000000000002`, with phone suffix captured at creation and a database sequence plus PK constraint guaranteeing uniqueness. IDs remain unchanged after phone updates. Phone and case-insensitive email shall each be unique within account type, permitting reuse across doctor/customer accounts. Hub/Terminal authentication and prescription lookup select CUSTOMER; Advisor authentication selects DOCTOR. Owner accounts are provisioned privately, never through public signup.
- **FR-35a** Hub and Advisor shall use 15-minute access tokens and database-backed refresh-token sessions. Remember Me selects a fixed refresh-session lifetime of 7 days; otherwise it is 1 day. Token rotation shall not extend the original session expiry. Remember Me shall not be offered on public Terminals. Browser token storage, rotation, revocation, and Redis behavior shall follow the finalized security policy in the technology-stack document.
- **FR-32** Customer PIN reset shall be available from the Hub login page only, without staff involvement: enter mobile number → _Forgot PIN?_ → SMS containing a **6-digit reset code** → verify code → set and confirm a new **4-digit PIN** → sign in again. Terminal shall not offer PIN recovery. Successful recovery shall revoke the customer's existing sessions and shall never automatically log the customer in.
- **FR-32a** The 6-digit reset code shall be single-use, shall expire on a short timer, and shall be invalidated once a new PIN is set or a newer code is issued.
- **FR-32b** Note the deliberate asymmetry: the **PIN is 4 digits** (typed often, protected by lockout) while the **reset code is 6 digits** (typed once, must resist guessing because it can change the PIN).
- **FR-32c** Doctors and owners shall recover their **passwords**, not PINs, through role-specific login-page SMS verification flows using the same shared code-generation and verification tools. Password recovery shall revoke existing sessions, require a fresh sign-in, and leave doctor approval and MFA enrollment unchanged. Owner account creation remains private.
- **FR-32d** Recovery shall enforce resend cooldowns, per-phone and per-source send limits, code expiry, bounded verification attempts, and single-use reset authorization. Unknown or ineligible accounts shall receive the same generic request response. Proofs shall be bound to one account role and purpose.
- **FR-33** A Terminal button shall generate a short-lived, one-use QR for that guest session. A signed-in Hub customer scans the QR to authorise login automatically, with no separate confirmation tap. Hub shall explain before scanning that it grants that kiosk access, validate the scan, and submit the existing approval request once. Terminal completion shall consume approval and rotate the guest token into a customer token without restarting the guest session's absolute clock. Scanning and background polling shall not renew Terminal activity. Invalid/expired scans shall never approve login; an uncertain approval shall be reconciled through status reads without replaying approval or reporting success before Terminal completion.
- **FR-34** Repeated failed PIN attempts shall lock the account temporarily, with exponential back-off, and the attempt counter shall be enforced server-side.
- **FR-34a** Because a 4-digit PIN has only 10,000 combinations, the system shall additionally rate-limit per mobile number, per terminal, and per source, and shall reject trivially guessable PINs (repeated digits, sequences, common patterns).
- **FR-34b** _(DOCUMENT, not BUILD)_ Recycled mobile numbers: in production, prolonged account inactivity would force re-verification before prescription or insurance data is exposed, so a reassigned number could not inherit a stranger's medical history. Unclaimed prescriptions addressed to a phone number carry the same risk; safe real-world claiming would require stronger patient matching than phone possession alone. Out of scope for the project build; document this production gap explicitly.
- **FR-34c** SMS delivery failure shall not strand the user — offer resend, an alternative channel where available, and a clear route to continue as a guest.
- **FR-35** Sign-out shall be automatic at session end and available manually at any time.
- **FR-36** A guest shall be able to complete an OTC purchase without ever creating an account, and account creation shall never be a precondition for payment.

### 2.7 Prescriptions

- **FR-37** A signed-in user shall see their claimed prescriptions in Terminal and Hub, split into current and previous, with issuing doctor, clinic, date, and status.
- **FR-38** Prescription detail shall show each line item with quantity prescribed, quantity already dispensed, refills remaining, and availability in this terminal.
- **FR-39** The app shall clearly mark line items this terminal cannot fulfil and state why (not stocked, out of stock, or expired stock). All products admitted to the prototype catalogue shall be machine-dispensable.
- **FR-40** Partial fulfilment shall be supported: the user may collect what is available while the remainder stays open for another kiosk or a branch.
- **FR-41** Every dispense against a prescription shall be recorded atomically against that prescription so the same units cannot be dispensed twice at two terminals.
- **FR-42** Expired, fully dispensed, and revoked prescriptions shall be non-dispensable and clearly labelled.
- **FR-43** The system shall enforce controlled-substance rules for the target jurisdiction, including any items the machine must refuse entirely.
- **FR-44** Prescription data shall be fetched per session and never cached on the terminal beyond session end.
- **FR-44a** A prescriber may issue a structured prescription to a patient's canonical phone number before an account exists. The backend shall retain it as **unclaimed**, without creating a patient account or making it dispensable.
- **FR-44b** For this academic build, a customer shall prove control of the prescription's exact canonical phone number and explicitly confirm a claim before attachment. That verified phone is the assignment key; manually entered name/DOB differences shall not themselves block a claim. No prescription contents shall be shown before the phone-ownership and authorization checks pass. A typed number alone shall never reveal contents or authorize a claim. This simplified rule does not prove real-world patient identity; the recycled-number/misassignment risk remains documented under FR-34b.
- **FR-44c** A prescription claimed through Hub shall be usable from any eligible Terminal after sign-in, subject to the same prescription validity, stock, and dispensing checks. The person shall not have to return to the doctor merely to have it assigned to a newly created account.
- **FR-44d** Claims with an unverified or different phone number, an existing conflicting customer link, or a dispute shall be blocked. Expired or revoked prescriptions shall not become dispensable through claiming. Name/DOB differences alone follow the account-priority rule in FR-44f. Issue, claim, correction, and dispense actions shall remain traceable through business records and restricted logs.
- **FR-44e** An authorized, approved doctor may look up an existing customer by exact canonical phone number during prescription creation. Advisor shall autofill `patient_phone_number`, `patient_first_name`, `patient_last_name`, and `patient_date_of_birth` from the linked customer identity/profile; the doctor shall confirm the intended patient. Return only these minimum fields, with rate limiting and no public lookup endpoint. If no customer exists, the doctor shall enter these fields manually.
- **FR-44f** The prescription's originally assigned `patient_phone_number` shall not be overwritten from subsequent account changes. When the account for that verified phone is linked under FR-44b, its `first_name`, `last_name`, and `date_of_birth` shall replace the prescription's working/displayed name and DOB, even if the doctor's manual entries differ. For example, an entry for Youssef Negm becomes Mohamed Ahmed when the verified account for the assigned phone contains that name. Retain the original issued identity snapshot separately for historical verification; current customer details have display priority, while the original assignment phone remains fixed.

### 2.8 Insurance

- **FR-45** A signed-in customer may activate mock insurance covering a configured set of products, with an expiry date and a maximum number of uses per calendar month.
- **FR-45a** The coverage percentage shall be configurable, defaulting to 75%. Coverage applies only to covered products; other items remain full price. No insurer gateway, insurance-plan catalogue, deductibles, or separate claim-submission tables are required. The monthly-use timezone and concurrent-use reservation rules shall be resolved during session/order design.
- **FR-46** Insurance shall be applied as an optional, skippable step immediately before payment.
- **FR-47** Applying a policy shall recalculate the total live and show an itemised breakdown: subtotal, covered amount, patient pays.
- **FR-48** Per-item coverage differences shall be visible, including items not covered at all.
- **FR-49** The backend shall check ownership, activation, expiry, covered products, and remaining monthly uses before reducing the price. Concurrent checkouts shall not exceed the monthly limit.
- **FR-50** Unavailable, expired, or exhausted insurance shall allow the customer to continue at full price after confirming the revised total.
- **FR-51** Final coverage shall reflect actual dispensed items. A cancelled or entirely failed purchase shall not consume a monthly use; an eligible completed or partially completed purchase consumes one use. Orders shall retain the applied insurance reference and coverage snapshot for counting and receipt accuracy.

Order status shall use only `PENDING`, `DISPENSING`, `CANCELLED`, `COMPLETED`, and `REVIEW_REQUIRED`. Confirmed per-line quantities represent partial fulfilment without a separate `PARTIAL` status. Uncertain payment or hardware outcomes require review, not a blind retry. A separate dispense-attempts table is not required.

### 2.9 Payment

- **FR-52** The app shall support digitally mocked payment without a physical card reader, and cash if the hardware is fitted.
- **FR-53** H.A.V.E never receives PAN, CVV or raw card details. Kashier hosted checkout collects test-card input. Provider API hosts and checkout URLs are test-only; no live-mode switch exists.
- **FR-54** Payment screens shall give clear digital confirmation instructions and live status; they shall not instruct customers to use a card reader.
- **FR-55** Use immediate Kashier test capture followed by simulated Terminal dispensing, or later collection for Hub orders. Authorize-before-dispense/capture-after-confirmation remains a future hardware/live-payment design, not this sandbox increment.
- **FR-56** A failed or declined payment shall return the user to a recoverable state with the cart intact and an alternative offered.
- **FR-57** Payment shall be idempotent: no retry, timeout, or reconnect may charge a customer twice.
- **FR-57a** Save cards optionally during a Hub hosted purchase. Kashier owns tokens; H.A.V.E retrieves customer-owned display-safe metadata without exposing tokens. Standalone no-purchase enrollment, direct token charging and in-app card removal are deferred.
- **FR-57b** Signed-in Terminal customers need a provider-saved card before checkout; otherwise save one during a Hub purchase first. Lookup outage means unavailable, not empty or guest fallback. Standard hosted checkout may still allow new-card entry and CVV/OTP. Guests use fresh checkout without account-card retrieval.

### 2.10 Dispensing

- **FR-58** The app shall command the dispensing subsystem per item and track per-item outcome.
- **FR-59** Dispensing progress shall be shown live, with a clear instruction to collect from the drawer.
- **FR-60** A dispense failure after a successful charge shall trigger an automatic refund or credit, notify the user on screen with a reference number, and raise an operational alert.
- **FR-61** The app shall not consider an order complete until every item is confirmed dispensed or explicitly reconciled as failed.
- **FR-62** Inventory shall be decremented on confirmed dispense, not on payment.
- **FR-63** The app shall detect and report an uncollected drawer.

### 2.11 Receipts and order history

- **FR-64** Every completed order shall generate a receipt available by three routes: **printed** at the terminal, **emailed**, and **stored in the account**.
- **FR-64a** For a signed-in user the receipt shall **always** be stored against the account immediately on completion, independently of any delivery choice made at the terminal, and shall be retrievable from **any terminal in the fleet** at any time. Account storage is the durable copy; print and email are convenience copies.
- **FR-64b** Guests must request printing. Signed-in Terminal customers choose Print or Go green. The current implementation calls a dedicated print stub and never claims actual paper was printed.
- **FR-64c** Every purchase requires receipt email, prefilled for signed-in customers and entered by guests. SMTP failures are durably retried without undoing payment or repeating dispensing.
- **FR-64d** The completion screen shall also **display** the receipt — line items, insurance breakdown, total, order reference — so it can be read or photographed before the user leaves.
- **FR-64e** Printer faults (paper out, jam, offline) shall be detected **before** the print option is offered; the option shall be hidden or disabled rather than failing after selection. Paper level shall be reported on the fleet monitoring heartbeat (FR-74).
- **FR-64f** A print failure after a completed sale shall never lose the receipt: fall back to on-screen display and offer email.
- **FR-64g** PDF download shall be offered in Hub, not on Terminal. A kiosk has no user device attached, so a download there would write a file to the terminal's own filesystem where the user can never retrieve it.
- **FR-65** Receipt email is required before checkout. Guests enter it using the touch keyboard; there is no skip-email action. Signed-in customers may use their prefilled email. This supersedes the earlier optional receipt-email policy.
- **FR-66** Because Terminal does not create accounts (FR-31), a guest shall be offered, after payment, an optional invitation to create an account in Hub. Attaching the just-completed receipt to that later Hub account requires a receipt-claim step to be designed with the receipts feature. The invitation shall be skippable and shall not block completion.
- **FR-67** Signed-in users shall access receipt history from any terminal, with full line items, insurance breakdown, reprint and resend-by-email at the kiosk, and PDF download on the web.
- **FR-68** _(SIMULATE)_ Every sale shall generate an **Egyptian Tax Authority e-receipt** in ETA's structured format, carrying issuer and branch identifiers, terminal serial, timestamp, item lines, VAT detail, totals, currency, and a UUID. Since a real taxpayer registration and e-seal certificate are unobtainable for an academic project, the document shall be signed with a self-generated key and the submission endpoint mocked — structure, signing, UUID and QR generation are real; only the transmission is stubbed.
- **FR-68a** The ETA verification QR shall be generated as part of the e-receipt and shall appear on the printed and emailed forms. It is a tax-verification artifact, not a download link; for this project it will not resolve against the real ETA portal, so point it at your own verification page or state plainly in the demo that it is inert.
- **FR-68b** ETA submission shall be queued and retried within the permitted submission window; an ETA outage shall never block a sale or hold the customer at the machine.
- **FR-68c** ETA acceptance and rejection responses shall be processed, persisted, and alerted on.

### 2.12 Help, emergencies, edge cases

- **FR-69** A pharmacist contact action shall be available from every screen.
- **FR-70** An emergency screen shall provide Egyptian emergency numbers — **112 unified, 123 ambulance** — the nearest hospital, and this terminal's exact physical location, and shall state plainly that the kiosk cannot help in an emergency.
- **FR-71** The app shall present designed states for: out of stock, partial fulfilment, payment declined, insurance rejected or unreachable, network offline, session timeout warning, dispense failure, and terminal out of service.
- **FR-72** Every error state shall offer at least one forward action and shall never dead-end.
- **FR-73** When the terminal cannot trade, the attract screen shall say so before the user invests effort in a session.

### 2.13 Catalogue and stock data

Hardware maintenance mode, diagnostics, and technician access belong to the hardware collaborators; this software team does not build a technician app or maintenance-mode interface.

- **FR-74** The terminal shall report health, stock levels, peripheral status, and connectivity to the central service on a heartbeat.
- Terminal records shall include `is_disabled`, default `false`; disabled terminals shall not start new purchases. Heartbeat freshness may live in Redis; a persistent `last_seen_at` column is not required. Batch, slot, per-terminal stock, and reservation records remain in the inventory design.
- **FR-75** Catalogue, pricing, stock, and planogram shall be stored centrally and made available to Terminal and Hub as appropriate. Initially, the software project team shall configure product and price records using controlled seed/database procedures; stock shall still change through restock and confirmed-dispense transactions. A dedicated H.A.V.E Operation frontend is deferred.
- **FR-76** The system shall track batch and expiry per stocked unit and shall block dispensing of expired stock.
- **FR-78** Software updates shall be deployable remotely to the fleet and shall never interrupt an active session.
- **FR-79** Business records shall retain payment outcomes, confirmed dispensed quantities, prescription changes, and applied insurance. Security-sensitive actions shall produce restricted structured logs without secrets or unnecessary health data. A separate generic audit-events table is not required. Dispense confirmation and recovery data may live on order lines and the device journal rather than a separate dispense-attempts table.

### 2.14 H.A.V.E Advisor doctor app

- **FR-80** Advisor shall be an independent doctor-facing web application with its own authentication and authorization boundary. Owner-only doctor-approval endpoints shall be provided by the central backend for a future owner application. They are not a general operations/admin interface or a clinical-assistant interface.
- **FR-81** Advisor shall communicate only with the central backend and shall never connect directly to Terminal or Hub.
- **FR-82** Doctor signup shall use four bilingual/RTL steps: doctor and clinic details, account with sequential SMS/email verification, professional image verification, then review and submit. Verification creates only an authenticated private seven-day registration draft; final submission alone creates a **pending** doctor account. No simulated professional-registry integration is required.
- **FR-82a** Final submission shall notify the configured owner email once of the pending application without including passwords, hashes, or secrets. Incomplete drafts shall not enter the Owner queue. Reviewable application details shall be available only through the owner-only endpoints.
- **FR-82b** The authenticated project owner shall list pending applications, view an application's full details together with the number of times that applicant was previously rejected, and explicitly approve or reject it. The backend shall record the decision, decision time, and approver. Approval activates the account directly; no doctor activation code or approval-code table is required. Rejection, with an optional reason, follows FR-82e to FR-82g. Only pending applications can be decided.
- **FR-82c** Advisor sign-in shall reflect the application status. Pending: show **Waiting for Approval** without prescribing access. Approved: the normal sign-in under the doctor authentication policy. Rejected: show that the application was rejected, the owner's rejection reason when one was given, and, while the applicant has fewer than three rejections, an option to sign up again. The number of rejections or remaining attempts shall not be displayed. A rejected doctor is recognised by the keyed hash of the phone number they enter and their retained password hash (FR-82e).
- **FR-82d** Owner endpoints shall be owner-only, provisioned outside public signup, and protected by strong authentication, server-side authorization, rate limits, CSRF protection, and short-lived native Django server-side sessions with no Remember Me option, a 10-minute inactivity limit, and a 2-hour non-extendable absolute maximum. They do not use the personal apps' JWT refresh flow. Ordinary doctors and customers shall not receive approval permissions.
- **FR-82e** When the owner rejects a pending application, the backend shall (1) send the applicant a rejection email containing the optional reason and no passwords, hashes, or secrets; a failed email does not undo the rejection, because sign-in shows the status (FR-82c); (2) erase the application's personal data: names, phone number, email address, license number, specialty, clinic details, and verification timestamps; and (3) keep the user and doctor records with only the user ID (which embeds three phone digits), approval status, decision time, approving owner, the rejection reason, the retained password hash, a rejection counter incremented by one, and keyed HMAC-SHA-256 hashes of the canonical phone number and of the normalised email address. The owner enters the optional reason when rejecting; it is stored with the decision, sent in the rejection email, and shown to the doctor at Advisor sign-in. The owner shall not include personal data in the reason. The hash key is a server-held secret stored outside the database, so the identifiers cannot be recovered by enumerating the small Egyptian mobile-number space. Rejection records are kept for as long as the system operates, so that the rejection limit remains enforceable (see PRV-9).
- **FR-82f** After phone and email verification, doctor signup shall compute the same keyed hashes. A match on either the phone or the email hash identifies a previously rejected applicant. With fewer than three rejections, signup reuses that applicant's existing records: the personal data is restored from the new signup, the hashes are cleared, the status returns to **Pending**, and the user ID and rejection counter are kept, even if the phone number changed. With three or more rejections, signup shall be refused with a generic message. The check runs only after verification, so entering a phone number or email cannot reveal whether it was ever rejected.
- **FR-82g** *Rationale for FR-82e and FR-82f (PDPL storage limitation).* Law No. 151 of 2020 requires a controller to erase personal data once the purpose of its collection has been fulfilled (controller obligations, Art. 4; the clause number shall be verified against the official Arabic text in the Official Gazette before it is cited in the report). A rejected application's purpose has ended, so its personal data is erased rather than archived. The keyed hashes are pseudonymised identifiers kept only to recognise a returning applicant and enforce the rejection limit; while the key exists they may still count as personal data, but they cannot identify anyone without the server secret. This narrows what H.A.V.E holds about people it has no relationship with. It does not end H.A.V.E's role as data controller, which continues for customers and approved doctors.
- **FR-82h** Registration shall require English/Arabic doctor name and clinic name/address, nationality, country of graduation, and manually entered medical school/university for this increment. Institution selection and OCR are future work. Specialty and Syndicate Registration Number are not applicant-required. Professional evidence consists only of graduation-certificate image, Egyptian ID front/back or non-Egyptian passport identity page, Syndicate-card image, and an optional practice-licence image with an expandable optional number field. Syndicate Registration Number and Practice Licence Number are distinct optional fields. Owner approval shall not require a checklist or either identifier.
- **FR-82i** Image capture shall offer approximately 50%-transparent document-framing guides, preview/retake/use-photo, and upload fallback, without claiming authenticity verification. Accept still JPEG/PNG/WebP up to 10 MiB each, validate actual image contents, normalize orientation and strip metadata. Images shall remain in persistent private storage outside public media; only the authenticated draft owner or authorized Owner reviewer may read them. Retain approved evidence for the account lifetime; reject/expire/replace operations shall erase files with durable deletion retries. An abandoned draft expires seven days after verification, without extension by reads. Authenticated resume shall show saved-progress age and Continue/Start-over choices. No personal form entries or images shall persist in browser storage.
- **FR-82j** After approval doctors may edit phone (new-number verification required), optional specialty and bilingual clinic name/address only. Other submitted identity/education fields remain non-editable. A completed phone change preserves account ID, approval and MFA while revoking existing Advisor sessions; the old phone remains active until successful verification. Password/security recovery remains unchanged. Prescription headers shall use stored bilingual details and immutable issuance snapshots; letterhead input shall not override locked identity fields. Keep untranslated identifiers on the English side and contact-line text verbatim.
- **FR-84** Doctors shall use a strong password and TOTP MFA through an existing authenticator app. Advisor shall provide enrollment and code-entry screens; no additional H.A.V.E frontend is required. The encrypted enrollment secret is durable; temporary challenges remain in Redis. Owner approval is activation, not login MFA. Issuing a prescription requires a valid approved-doctor session; no additional signing authenticator challenge or signing freshness timer is required.
- **FR-87** Before issuing, the doctor shall confirm patient identity and canonical phone number. Exact-phone lookup shall autofill an existing customer's minimum identity details under FR-44e. Otherwise the doctor shall enter them manually and issue an unclaimed prescription. Doctor lookup does not authorize a customer claim or reveal prescriptions, order history, or other account data.
- **FR-88** The authoritative prescription shall be structured data, not an uploaded PDF or image. It shall record the intended patient's identifying details and phone number (and account link only after a safe claim), prescriber, clinic, issue and expiry timestamps, medicine identifiers, dosage instructions, quantity, refill rules, status and signature metadata.
- **FR-89** Only an authorized doctor account may issue a prescription. There is no delegated draft or review workflow.
- **FR-90** Advisor shall support prescription revocation with a required reason, actor and timestamp. Signed clinical content shall be versioned rather than overwritten.
- **FR-91** Doctor signup, owner approval/rejection, login, prescription issue, and revocation shall be traceable through business records and restricted structured logs. A rejected application keeps its decision, decision time, approving owner, rejection reason, and rejection counter (FR-82e); its personal data is not retained. No generic audit-events table is required.
- **FR-92** Controlled and narcotic medicines shall be excluded from the Advisor prototype.
- **FR-93** Advisor shall show prescription delivery/claim/status information from the central backend but shall not directly command dispensing hardware.

### 2.15 H.A.V.E Hub customer app

- **FR-94** Hub shall be a separate customer-facing app usable away from a Terminal, connected to the same central backend and customer accounts.
- **FR-95** A customer shall be able to create an account at home, verify a phone number and an email address, sign in, reset a PIN, and view claimed prescriptions and order/receipt history. A customer who has no account when the doctor issues a prescription may register later and claim it without another clinic visit, subject to FR-44b–FR-44d.
- **FR-96** Hub shall show nearby Terminal locations using a map or location list, with address and availability status. The customer shall be able to select a location manually without granting device-location access.
- **FR-97** Hub Browse medicines first requires choosing a collection Terminal. Categories, search, products, availability and cart validation use that machine. Refresh visible reads every 15 seconds and on visibility without overlap or expiry renewal. Show Redis cart failures separately from catalogue availability.
- **FR-98** Hub displays customer-owned saved-card metadata and explains saving during a Hub purchase. No standalone add-card form. Guests can pay without an account; signed-in Terminal payment follows FR-57b.
- **FR-99** Implement Kashier test checkout, owned Order History under My Profile, receipts, cancellation and explicit reorder. Reorder validates current machine stock/prices, confirms replacing nonempty baskets and reports unavailable quantities without substitution, clamping or automatic charging.
- **FR-99a** Verified Hub payment starts a fixed 24-hour collection window. Only the owning customer at the selected Terminal may collect. Collection and expiry lock the same order; collection at/after deadline is rejected even if the worker is late.
- **FR-99b** Expired paid orders become CANCELLED/COLLECTION_EXPIRED. Release allocations once without incrementing physical stock, durably request the full original-order paid amount as a test refund, email expiry/refund-processing, and send confirmation only after provider confirmation. Pending/failed refunds are not completed; current carts stay untouched.
- **FR-99c** Every purchase requires receipt email with durable SMTP retries. Guests also require printing; signed-in Terminal customers choose Print or Go green. Printing is explicitly simulated by a dedicated stub. Browser success parameters never prove payment; signed notifications trigger independent reconciliation.

---

## 3. Non-functional requirements

### 3.1 Performance

- **NFR-1** Touch feedback within 100 ms; screen transitions under 300 ms.
- **NFR-2** Search results within 500 ms for the local catalogue.
- **NFR-3** Cold boot to attract screen within 60 s after power-on.
- **NFR-4** A complete guest OTC purchase achievable in under 90 seconds.
- **NFR-5** Any operation exceeding 500 ms shall show progress feedback.

### 3.2 Availability and resilience

- **NFR-6** Target 99.5% terminal availability during trading hours.
- **NFR-7** The catalogue, browse, search, symptom guidance, and cart shall function with the network down.
- **NFR-8** Prescriptions, insurance, account sign-in, and mocked digital payment require connectivity; their unavailability shall degrade gracefully to a clearly explained cash-and-OTC mode if cash hardware is fitted, rather than taking the terminal offline.
- **NFR-9** No single failure — network, backend, insurer, email — shall be able to take money without delivering goods, or deliver goods without recording the transaction.
- **NFR-10** Transactions interrupted by power loss shall be reconciled automatically on restart.
- **NFR-11** Outbound transactional email shall be queued and retried.

### 3.3 Usability and accessibility

- **NFR-12** Fixed 1024×600 landscape; no layout may require scrolling as its primary interaction.
- **NFR-13** Touch targets ≥56 px; primary actions ≥64 px.
- **NFR-14** Body text ≥18 px; nothing below 15 px.
- **NFR-15** Contrast shall meet WCAG 2.1 AA at minimum, chosen for readability under bright ambient light.
- **NFR-16** The interface shall be operable by a first-time user with no instruction and no prior exposure.
- **NFR-17** Content shall be written at a general-public reading level in both languages, avoiding clinical jargon.
- **NFR-18** No interaction shall depend on hover, precise pointing, multi-touch, or sustained fine motor control.

### 3.4 Maintainability and fleet scale

- **NFR-19** The architecture shall support a fleet of terminals from one central service, with per-terminal catalogue and planogram.
- **NFR-20** Content, pricing, and copy shall be changeable without redeploying the terminal application.
- **NFR-21** Terminals shall be individually identifiable in all logs, transactions, and receipts.
- **NFR-22** The terminal app shall self-recover from a crash back to the attract screen without manual intervention.

### 3.5 Observability

- **NFR-23** Structured logging of session funnel, errors, peripheral events, and abandonment points.
- **NFR-24** Alerting on dispense failure, payment anomaly, low stock, peripheral fault, and terminal unreachable.
- **NFR-25** Analytics shall never log personal or health data in identifiable form.

---

## 4. Security requirements

- **SEC-1** All traffic between terminal and backend shall be TLS 1.2+ with certificate validation; a terminal shall refuse to operate on an untrusted connection.
- **SEC-2** Each terminal shall authenticate device-agent requests using its protected per-terminal credential. Store one credential hash on the terminal record; no separate credentials table is required. Disabling the terminal or replacing its credential revokes device access. Raw credentials shall never be embedded in frontend JavaScript.
- **SEC-3** PINs shall be stored only as salted hashes with a modern KDF, never in plaintext or recoverable form, and never on the terminal.
- **SEC-4** Authentication, rate limiting, lockout, and all authorisation decisions shall be enforced server-side. The terminal is untrusted.
- **SEC-5** PIN and code entry shall be masked, resistant to shoulder-surfing, and shall not appear in logs, analytics, crash reports, or screenshots.
- **SEC-6** The terminal shall run in a locked-down kiosk mode with no access to the OS, browser chrome, file system, developer tools, external navigation, or system settings.
- **SEC-7** Ports, debug interfaces, and remote-access channels shall be disabled or authenticated in production.
- **SEC-8** Card data shall never enter application scope; the integration shall be designed to keep the app out of PCI DSS scope as far as possible, and the residual scope shall be documented.
- **SEC-9** Session tokens shall be short-lived, bound to the terminal and session, and invalidated on session end.
- **SEC-10** Personal and health data shall be encrypted at rest centrally and shall not be persisted on the terminal.
- **SEC-11** Prescription access shall be authorised per request against the authenticated account; a terminal shall never be able to enumerate prescriptions.
- **SEC-12** Doctor activation/rejection shall require an authenticated owner session on the owner-only endpoints. Prescription issue/revocation and refunds shall require their respective server-side permissions. Decisions and financial outcomes shall be retained in business records and security actions in restricted logs; no generic audit-events table is required. Hardware maintenance belongs to the hardware team; initial prices remain database-configured.
- **SEC-13** Input from every source shall be validated server-side. Guidance tree and lookup-table publications shall be validated for valid branches, reachable outcomes, permitted products, and safety restrictions before distribution. Offline guidance shall use a validated versioned snapshot; client recommendations shall never bypass backend checkout or prescribing authorization.
- **SEC-14** The system shall defend against automated abuse of the code-sending endpoints (email bombing, enumeration of registered accounts).
- **SEC-15** Physical tamper events shall be detectable and shall raise an alert.
- **SEC-16** Terminal and Hub customer sessions shall have separate token/session policies. A Hub login or saved method shall never silently authorize a Terminal payment, and any Terminal session shall be cleared for the next visitor.
- **SEC-17** Unclaimed prescription lookup and claim attempts shall be server-side rate-limited and audited, shall not expose whether a phone number has a prescription to an unauthorized caller, and shall enforce the patient-detail checks in FR-44b. Disputed claims shall be suspended until reviewed.
- **SEC-18** Saved payment-method references shall be bound to the customer account, usable only after server-side authorization and the payment-provider's required checks, and revocable by the customer. Raw card data shall remain outside H.A.V.E application storage.

---

## 5. Privacy and regulatory — Egypt

> **Scope: DOCUMENT, not BUILD.** This section is written up for the report and defence, not implemented. It is a legal summary, not legal advice. If this project were ever commercialised, every item here would need confirmation by an Egyptian lawyer with pharmacy-sector experience.

### 5.1 Pharmacy practice — the project's largest open risk

Pharmacy practice in Egypt is regulated by the Ministry of Health and the **Egyptian Drug Authority (EDA)**, with **Law No. 127 of 1955** as the foundational statute. That law frames pharmacy as a licensed technical profession: the pharmacist prepares and dispenses medicines, dispensing of prescription-only medicines follows a licensed physician's prescription, and the pharmacist may not determine treatment or dosage for prescription-only drugs.

Nothing in the available public material establishes a framework authorising an **unattended machine** to perform dispensing without a licensed pharmacist. Three consequences:

- **REG-1** In a commercial deployment the legal basis for automated dispensing would have to be established with the EDA before development. This project proceeds on the explicit stated assumption that it is a non-operational prototype.
- **REG-2** A commercial version would likely need a **pharmacist-in-the-loop**: a licensed pharmacist reviewing and authorising dispenses remotely, with identity and decision recorded per transaction. Worth naming in the report as the single largest gap between the prototype and a deployable product, since it is architectural rather than cosmetic.
- **REG-3** The symptom-recommendation feature sits close to the line Law 127 draws around determining treatment. Even in a prototype, constrain it strictly to OTC guidance and keep the disclaimer prominent — an examiner will probe this, and "we recognised the boundary and designed within it" is a much better answer than not having noticed.

### 5.2 Other Egyptian regulatory requirements

- **REG-4** Only products registered with the EDA may be dispensed; displayed product information shall match approved labelling.
- **REG-5** Pricing shall respect Egypt's regulated medicine pricing regime.
- **REG-6** Controlled and narcotic substances shall be handled per the Egyptian schedule, up to and including outright exclusion from the machine. Recommended default for v1: **exclude entirely.**
- **REG-7** The system shall be able to report dispensing events to Egypt's pharmaceutical **track-and-trace regime (EPTTS)**, which monitors EPCIS events including dispensing. This implies capturing serialisation data per pack at restock and at dispense.
- **REG-8** Recall handling: the system shall be able to identify and immobilise affected batches across the fleet on command.
- **REG-9** VAT shall be applied per Egyptian rules, with medicine-specific treatment confirmed with a tax adviser.

### 5.3 Data protection — PDPL

Egypt's **Personal Data Protection Law No. 151 of 2020** became fully operational with Executive Regulations issued by Decree No. 816 on 1 November 2025, supervised by the **Personal Data Protection Centre (PDPC)**. A one-year grace period runs to **31 October 2026** — which is roughly two months from now, so this system will be built into a fully enforced regime, not a permissive one.

- **PRV-1** Prescription contents, symptom inputs, and purchase history constitute **health data** and shall be treated as sensitive personal data under the PDPL.
- **PRV-2** The applicable **PDPC licences or permits** shall be identified early — the licensing regime attaches to collecting, storing, transferring and processing electronic personal data, with separate licences for cross-border transfer, electronic marketing, and video surveillance. **Any camera on the kiosk may trigger the surveillance licence.** The PDPC application portal was expected to open around mid-2026; confirm current status.
- **PRV-3** A **Data Protection Officer** shall be appointed if the Regulations require one for this processing profile.
- **PRV-4** **Data residency:** hosting personal data outside Egypt is a cross-border transfer requiring authorisation. This constrains cloud region choice and must be settled before infrastructure is procured.
- **PRV-5** Consent shall be explicit, informed, and recorded; the privacy notice shall be reachable on the terminal in Arabic and English before any personal data is entered.
- **PRV-6** Data minimisation: guests shall remain unidentified, and the kiosk shall collect only what the transaction requires.
- **PRV-7** Screens showing personal or prescription data shall auto-clear on a short timer independent of the main session timeout.
- **PRV-8** Users shall be able to exercise access, correction, erasure, and objection rights.
- **PRV-9** Retention shall be defined per data class: dispensing records kept as long as pharmacy and tax law require (tax records at least five years), symptom and analytics data anonymised early.
- **PRV-10** Breach notification procedures shall meet the PDPC's timelines.
- **PRV-11** Processor contracts (SMS gateway, payment processor, cloud host, email provider) shall carry PDPL-compliant terms.
- **PRV-12** No camera imagery shall be retained beyond the decode operation it was captured for.

---

## 6. Integration requirements

| Integration                                                                                        | Direction                | Criticality                                        | Failure behaviour                                                                                                                         |
| -------------------------------------------------------------------------------------------------- | ------------------------ | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Dispensing controller                                                                              | Bidirectional, local     | Blocking                                           | Terminal cannot trade; report out of service                                                                                              |
| Mock digital payment provider                                                                    | Bidirectional, network   | Blocking for digital payment                       | Fall back to cash if fitted, else pause checkout                                                                                          |
| Thermal receipt printer (ESC/POS, USB or serial)                                                   | Outbound, local          | Optional                                           | Hide the print option; fall back to on-screen and email                                                                                   |
| QR / camera                                                                                        | Inbound, local           | Optional                                           | Fall back to manual entry                                                                                                                 |
| Central backend                                                                                    | Bidirectional            | Partial                                            | Offline mode: OTC + cash only                                                                                                             |
| SMS gateway (OTP)                                                                                  | Outbound                 | Blocking for sign-in/sign-up                       | Retry, offer resend, guest route stays open                                                                                               |
| **ETA e-receipt system**                                                                           | Outbound                 | Deferred-blocking                                  | Queue and retry within the permitted window; never hold the customer                                                                      |
| **EPTTS track & trace**                                                                            | Outbound                 | Deferred-blocking                                  | Queue dispense events; reconcile when connectivity returns                                                                                |
| Local mock insurance calculation                                                                   | Internal backend         | Optional                                           | Invalid, expired, or exhausted activation: offer full-price checkout                                                                       |
| H.A.V.E Advisor prescription source                                                                | Internal via central API | Optional for Terminal operation                    | Advisor unavailable: existing central prescriptions remain available; creating new prescriptions is unavailable; OTC Terminal mode continues |
| H.A.V.E Hub                                                                                         | Bidirectional via central API | Optional for Terminal operation                | Hub unavailable: Terminal remains usable; Hub signup, browsing, and saved-method management are unavailable |
| Email service                                                                                      | Outbound                 | Blocking for sign-up (email verification); optional for notifications and receipts | Sign-up returns a retryable error and resumes once email delivery works; retry notification or receipt delivery; a failed rejection email does not undo the rejection; owner approval remains available through the owner endpoints |
| Remote pharmacist                                                                                  | Bidirectional            | **Possibly blocking — see REG-2 (DOCUMENT scope)** | If pharmacist authorisation is legally required, no dispense may proceed without it                                                       |

---

## 7. Constraints and assumptions

- **C-1** 1024×600 landscape touchscreen, finger input, no physical keyboard.
- **C-2** 50–150 SKUs per terminal — small enough to browse exhaustively.
- **C-3** Unattended public placement; every user is assumed to be a stranger and a first-time user.
- **C-4** Bilingual Arabic/English is mandatory. The user picks the language at the start of every session; neither is pre-selected.
- **C-6** Currency is EGP. Prices are regulated and change by government decision, so pricing must be centrally updatable at short notice.
- **C-7** Cash remains significant in the Egyptian retail market; a card-only terminal will exclude a meaningful share of customers.
- **C-5** Network connectivity is assumed intermittent, not guaranteed.
- **A-1** Doctors issue structured digital prescriptions through Advisor into the central backend, including for people who have not registered, and never interact directly with a Terminal.
- **A-2** Restocking is manual and periodic; the app does not control inventory arrival.
- **A-3** A licensed pharmacist is reachable during defined hours. **For a future commercial deployment, any pharmacist-authorisation requirement discussed in REG-2 would affect operating hours and staffing; this is independent of the resolved D-4 guidance algorithm.**
- **A-4** The operator holds, or can obtain, the pharmacy licence under which these machines trade.

---

## 8. Explicitly out of scope (v1)

Enclosure, robotics, refrigeration, physical security design, and the hardware team's maintenance mode/technician interface · the insurer's own systems · back-office ERP and procurement · delivery of any kind · real professional-registry, EDA, Ministry, Surescripts or pharmacy-network integration · controlled/narcotic prescribing in Advisor · a dedicated H.A.V.E Operation frontend.

## Purchase implementation update — 2026-10-17

The revised FR-27/28/53/55/57/97–99 above supersede the historical shared-cart and deferred-purchase checkpoints. PostgreSQL stores orders, allocated order lines, reservations, payment attempts and immutable receipts. Redis stores separate baskets only. Hub selects a collection Terminal before browsing; Hub baskets are isolated by customer and machine, while Terminal baskets belong only to their active sessions.

Kashier hosted checkout is sandbox-only with immediate test capture. Signed-in Terminal customers need an existing provider-saved card (first saved during a Hub purchase); guests use fresh checkout. Kashier may still show new-card entry, CVV/OTP or sandbox wallets. Every purchase requires receipt email; guests also request printing. Customers choose Print or Go green. Printing/dispensing are explicitly simulated; physical printer, ETA, insurance and prescription checkout remain future work.

Paid Hub orders reserve their selected machine for 24 hours from confirmed payment. Expiry cancels collection, releases allocations once (never increments physical stock), queues a full original-order test refund and emails processing; only provider confirmation triggers refund confirmation email. Owner endpoints support cancellation/reconciliation. Unknown outcomes retain stock and require reconciliation, not blind mutation retries. Current cart edits remain untouched by paid-order expiry/refunds.

## Customer shopping recovery update — 2026-10-18

This update supersedes the separate signed-in Hub/Kiosk basket rules in the historical checkpoints. Customer baskets now share the existing customer+Terminal Redis key. Guest baskets remain private to the active session; existing saved Hub baskets are preserved.

- **FR-100** Highlight My Profile with a collection count and guidance for paid, pending, unexpired collection orders. Order History inside Profile has a number-only badge. Distinguish collection here from orders at another named machine. Refresh summaries on entry/actions and every 15 visible seconds; unpaid/review-required orders are not ready for collection.
- **FR-101** Hub chooses a Terminal before browsing and displays that customer's saved-basket quantity per machine. Include disabled machines with a disabled, approximately half-opacity control and centred unavailable message. Another guest/customer's valid session shows “This kiosk is physically used by another user.” with an availability warning before browsing. Own sessions need no warning; unreadable occupancy is explicitly unknown. Session usage starts after language selection and never changes hardware status or reveals identity.
- **FR-102** Reserve only when the customer explicitly opens secure test payment. Retain an immutable item/price snapshot and a fixed 15-minute provider/reservation deadline. Physical stock is unchanged until successful fulfilment. Prevent concurrent duplicate unpaid customer+machine attempts. Show unfinished attempts separately with Continue payment and confirmed Cancel checkout; resumption never creates a provider session or extends its deadline.
- **FR-103** Customers may resume through either app with ownership checks; Kiosk requires the assigned machine, active authentication and saved-card eligibility. Guests may resume/cancel only in their original valid session. The latest explicitly authorised payment location controls fulfilment: an unpaid attempt resumed at its assigned Kiosk may dispense after verified payment only while that bound session remains valid, regardless of original purchase channel; Hub completion requires collection. An expired/replaced Kiosk session prevents unattended dispensing and requires customer collection instead. Collection retains the existing 24-hour verified-payment window, expiry/refund/email rules.
- **FR-104** Newly created provider sessions return through the already-configured Hub HTTPS handler, then only the latest authorised configured Hub/Kiosk destination. Never trust browser status parameters. Kiosk results require device authentication plus short-lived order-scoped HttpOnly cookies; preserve simulator selectors, new-visitor revocation and 60-second receipt inactivity. Old provider return screens remain supported.
- **FR-105** At unpaid expiry, stop offering resume and reconcile/close the provider session before cancellation/releasing allocations. Uncertain outcomes remain Checking payment with durable review work. Honour verified pre-deadline payment even when notification is late. Definitively cancelled purchases never dispense on late payment; queue a full test refund. Never blindly retry uncertain charges/refunds.

No real payments, hardware, Advisor/Admin frontend or networking/DNS changes are included. External webhook/public HTTPS reachability and user-operated Kashier sandbox submissions remain separate acceptance checks.

## Checkout-loop correction — 2026-10-18

An expired attempt whose session-creation response was lost must not remain a
permanent customer checkout lock. After the original deadline plus a 60-second
creation-settlement margin, the provider adapter may confirm failed creation only
after a complete unfiltered merchant-session sweep and a successful complete empty
provider-order search. A filtered empty search alone, incomplete pagination,
provider outage or any order match is not proof; those attempts stay protected.
Confirmed absent creation cancels the unpaid attempt and releases reservations,
never changing physical stock or deleting the saved basket.

A new checkout request encountering an existing owned unfinished attempt returns
its immutable snapshot without creating/reopening payment. The user explicitly
resumes or checks that attempt. A stale-cart rejection before order creation loads
the current basket for review and permits a fresh explicit request; uncertain
responses must retain their original idempotency key. Checking-payment screens
offer a working read-only status refresh and specific cancellation-pending wording,
not an unrelated stock-conflict error. Guests may read only their exact original
checkout under the same valid device/session, never general account history.

## Payment return and attention update — 2026-10-18

- **FR-106** Following verified completed Kiosk payment, offer Continue session and End session. Continue explicitly consumes the order-scoped HttpOnly result proof plus device authentication to rotate the token of the exact still-live bound session, keeping its identity, language and original maximum deadline. Never automatically restore login on page load, persist bearer tokens, revive expired/replaced/revoked sessions or authenticate from return parameters. End closes the bound session and clears the private result; the existing 60-second result inactivity reset remains.
- **FR-107** A successful unpaid checkout resumption at the assigned physical Kiosk authorises immediate simulated dispensing in that currently authenticated session, not a second receive-order step. Resume in Hub remains collection-required. Authorisation happens before provider verification; fulfilment rechecks current session liveness and is idempotent. Already-paid collection orders retain their explicit collection workflow.
- **FR-108** My Profile attracts attention for both paid collectable orders and actionable awaiting-payment checkouts, with distinct translated wording. The Order History entry shows the combined number only. Expired/checking/review-required attempts never masquerade as ready-to-collect or resumable payments. Background summary reads do not renew authentication, cart or payment deadlines.

This update supersedes historical receipt-only forced-restart and original-channel-always-controls-collection descriptions. Existing idle/absolute authentication limits, saved-card rules, guest isolation and no-unattended-dispensing safeguards remain. No new environment variables, migrations or networking changes are required. Live Kashier submission remains user-operated.

## Separate profile indicators — 2026-10-19

My Profile's Ready to collect badge counts only paid, collectable orders. Actionable
awaiting-payment checkouts appear separately as an amber warning at the bottom-inline-end
of the card (bottom-right in English, mirrored in Arabic), with their own count.
For one ready order and one unpaid checkout, show 1 Ready to collect plus Awaiting
payment · 1, never 2 Ready to collect. With no ready orders, omit the collection
badge/highlight; with no unpaid checkouts, omit the warning. Order History's existing
combined number-only attention badge remains unchanged. This is presentation only;
API counts, payment/session rules and summary polling are unchanged.

Hub orientation refinement — 2026-10-19: in portrait, actionable unpaid checkout
attention replaces My Profile's decorative icon with a warning symbol, without
visible payment wording. In landscape, restore the profile icon and full bottom-end
payment warning/count. Keep the unpaid count available to assistive technology in
both orientations. With no unpaid checkouts, retain the normal profile icon.
Collection indicators and Kiosk presentation remain unchanged.

## Expanded Owner portal agreement — 2026-11-07

This agreement supersedes the historical heading-only Admin and doctor-review-only
scope. Full Advisor screens and prescriptions remain a separate subsequent milestone.

- **FR-109** H.A.V.E Admin is an English-only, responsive private Owner portal with
  Overview, Doctors, Customers, Orders & Payments, Catalogue, Inventory, Kiosks,
  Technical and Activity sections. Reuse AutoPharm's bundled fonts, dark navigation,
  purple actions and light content surfaces. Preserve selected records, focus, scroll
  and unsaved drafts on refresh. Provide keyboard dialogs and reduced-motion support.
- **FR-110** Reuse privately provisioned Owner phone/password login and SMS recovery,
  server-side sessions and CSRF. Retain ten-minute inactivity and fixed two-hour
  absolute expiry; no Remember Me. Only throttled human activity renews inactivity.
  Polling never renews a deadline. Cross-tab logout/expiry clears private state and
  discards late responses.
- **FR-111** Review pending doctor applications with existing approval/rejection,
  erasure and reapplication limits. New submissions record their real date; unknown
  historical submission dates stay unknown. Block/unblock/force-sign-out apply only
  to customers and approved doctors. Blocking requires a reason and invalidates Hub,
  Advisor, Terminal and QR authorization. Unblocking needs fresh login and preserves
  passwords, PINs, approval, MFA, orders and all existing deadlines. Confirmations
  identify outstanding paid collections.
- **FR-112** Search paginated account and order support records. Reuse existing
  cancellation, payment/refund reconciliation and receipt-delivery services with
  durable idempotent action IDs and explicit outcomes. Unknown results remain unknown.
  Completed orders cannot be cancelled; no arbitrary paid/refunded/dispensed override.
- **FR-113** Edit bilingual categories/products, prices, limits and future availability.
  Deactivate referenced records rather than deleting them; preserve existing order
  snapshots. Validate persistent optional images. Product image editing is available
  from both Catalogue and Inventory through the same nullable customer image field.
- **FR-114** Manage batches, expiry, slots, capacities and stock. Serialize stock
  adjustments/reservations; protect active allocations, capacity, product/batch match
  and expiry. Reassignment needs empty stock and no active allocations. Editable
  records have revisions; stale writes require review with a conflict response.
- **FR-114a** Owner restocking transfers packs from external batch balances using
  atomic, idempotent movements. A different product is blocked until the slot is
  emptied by returning packs to external inventory under their original batches.
  Protect active allocations and conserve batch totals during reconciliation.
  Inventory provides 25 fixed physical positions in five columns and five
  rows, with front and angled views and actual-capacity fill bars. Reserved packs
  are orange with text counts; product/image editing reuses
  Catalogue. Keyboard and touch can perform the same transfers as drag-and-drop.
- **FR-114b** Overview provides Cairo-time business charts and analytics, a
  Saturday-start week, system health and fleet summaries. Revenue counts confirmed
  successful captures; refunds and transaction outcomes retain their true states.
  Historical category evidence stays unknown when no sale snapshot exists.
- **FR-114c** Kiosk connection, valid customer session and Owner availability are
  independent indicators. A fresh heartbeat (45 seconds) shows Online even when
  the legacy saved machine status is OFFLINE. Redis failure reports Unknown.
- **FR-114d** Technical has Health, Usage, Incidents and Service Controls. Health
  includes per-service history/resource inspection. Overview contains page
  experience and resource summaries. Usage shows anonymous action counts/trends.
  Incident details identify observed triggers, affected targets, known impact and
  relevant service/action links without inventing a cause.
- **FR-115** Individual Kiosk Maintenance is separate from connectivity, container
  status and credential revocation. Reject activation when any valid session exists,
  session state is unknown or unsafe local financial/dispensing work exists. No
  force, drain, queue or schedule. Recheck under the session/financial locks. Warn
  that ALL access, including collection, stops and display paid waiting orders and
  their unchanged deadlines. Maintenance preserves baskets, payment truth, expiry/
  refund rules and health/reconciliation; explicit Owner action restores service.
- **FR-116** Admin is available at localhost and private Tailscale Serve HTTPS port
  9443. Preserve public Hub/Kiosk mappings on 443/8443. Exact-origin Host, CSRF and
  forwarding rules apply. Public app proxies reject Owner/internal routes and strip
  Owner session cookies because ports on one hostname share cookies.
- **FR-117** Owner-only Technical monitoring reports Web Vitals LCP/INP/CLS separately
  from explicit screen-data-ready times; API counts/latency/server errors; separate
  validation/authentication rejections; grouped frontend failures; anonymous feature
  event totals; backend-verified shopping outcomes; worker progress/backlogs/failures;
  application last-seen; and Windows host versus container CPU/memory. Peripheral
  health remains unknown unless reported. Anonymous counts are not unique users or
  unique-user conversion. No live service-log viewer.
- **FR-118** Telemetry accepts fixed metrics/events/labels only, excluding input text,
  search queries, clinical content, credentials, persistent visitor identities and
  recordings. Health checks, routine polls and telemetry traffic are excluded from
  journey usage/error rates. Telemetry failure never fails or delays shopping.
- **FR-119** Collect host/container samples every five seconds in a bounded fifteen-
  minute live window. Keep one-minute aggregates seven days; unresolved incidents
  remain, resolved incidents thirty days. Keep privileged activity for prototype
  lifetime. Visible summaries refresh fifteen seconds; resources five seconds. Pause
  polling when hidden and refresh on return. Distinguish live/stale/unavailable/
  unknown/no-data; retain last-known values and timestamps. Stopped containers have
  missing samples. Show at most four bounded SVG charts with units, sample counts,
  timestamps, visible current values and accessible data tables.
- **FR-120** Owners may Start/Stop/Restart only Hub, Kiosk, Advisor and order-worker
  through an outbound-only authenticated Windows host agent. Backend, database,
  Redis and Admin are protected; neither browser nor Django gets a Docker socket.
  Restrict Compose project/service labels, show impact/eligibility, serialize per
  service, expire queued jobs and journal commands. Block Kiosk Stop/Restart while
  affected machines are active/unknown/unsafe, including races with new work. Worker
  stopping must quiesce gracefully. Never replay an uncertain Restart automatically;
  report unconfirmed results and reconcile evidence. Docker Desktop handles daemon/
  protected-core recovery.
- **FR-121** Privileged history records actor/action/target/time/outcome and permitted
  operational changes without copying credentials, sensitive application contents or
  erased doctor details. Additive migrations, isolated backend tests, frontend
  checks/builds and standard/live/private-origin regressions establish readiness;
  previously completed manual checks are recorded as user-verified separately.

Implementation details and interfaces: [Admin contract](docs/admin-implementation-contract.md)
and [Admin app guide](../../docs/admin-implementation-contract.md).

## 8. Hub prescriptions and express pickup

- **FR-122** A verified customer shall explicitly claim prescriptions assigned to the exact canonical phone, including after delayed registration. Preserve original signed identity and use account identity for customer display. Conflicting or disputed claims are denied. Expired/revoked records remain readable after authorized claim.
- **FR-123** Hub shall show current and previous prescriptions with issuer, clinic, dates, signed instructions, authorized packs, dispensed packs, held packs and refill balances. Customers may exclude lines or buy fewer packs at an eligible selected machine. Finish the current supply before using another permitted refill.
- **FR-124** Checkout shall atomically reserve stock and prescription allowance. Cancellation or confirmed expiry releases holds. Verified dispensing consumes each pack once, including under concurrent purchases at different machines. An invalid purchased prescription stops the whole paid order and initiates its full refund.
- **FR-125** Any eligible paid customer collection order may receive an opaque three-minute pickup pass bound to that order, customer credential generation and assigned machine. Replacing or dismissing it invalidates the previous pass. Passes cannot extend the original collection deadline and never authorize account login.
- **FR-126** Idle Kiosks shall accept a keyboard-wedge QR reader and an explicit scan/entry alternative. The pickup prompt shows only the order suffix and pack count. Collect order rechecks authorization and dispenses once. Not now invalidates the pass while preserving the order. Active/unknown sessions, maintenance, disabled machines, wrong machines, expired codes and revoked credentials deny pickup.
- **FR-127** After collection or Not now, offer Sign in and Finish. Sign in prefills only the phone in memory and requires the normal PIN. Finish or timeout clears private pickup state. Pickup confirmation reserves machine access against session creation and maintenance until dismissal, completion or pass expiry.

<!-- END PROJECT REQUIREMENTS SNAPSHOT -->

## Hub implementation decisions — Increment 3

- Responsive customer app at localhost:5174; not a fixed-size Terminal.
- Shared local Inter/Noto Sans Arabic fonts, dark header, purple actions and light
  surfaces. Compact dashboard tiles differ from the Terminal card layout.
- English/Arabic language switch persists only language; correct document lang/dir.
  Stored names stay Latin; phone, PIN, codes, email, dates and IDs stay readable LTR.
- Public flows: phone + four-digit PIN login with Remember Me; signup verifies SMS
  then email; Forgot PIN verifies SMS then changes PIN. Signup/reset never auto-login.
- Signup DOB autoformats DD/MM/YYYY and is sent as DD-MM-YYYY. PINs/codes are strings.
  Django normalizes Egyptian phones, including input without a leading zero.
- Signup resend uses the existing signup endpoint, warns that both verification
  steps restart, preserves non-secret fields, and requires PIN re-entry.
- Dirty signup/verification reload uses the standard browser confirmation. Blank
  initial signup does not warn. Sensitive drafts/proofs exist only in memory.
- Access is memory-only. HttpOnly refresh cookie is managed by the backend/browser.
  Startup attempts refresh; cookie operations serialize across same-origin tabs
  through Web Locks. Only safe reads retry once after refresh; never sensitive POSTs.
- Backend access/family durations remain 15 minutes and one/seven days. No extending
  family expiry, no additional Hub inactivity policy, no authentication redesign.
- Sign out revokes server state and clears local identity immediately. It broadcasts
  a state-change signal (no tokens/user data). Offline logout shows an unconfirmed
  server-logout warning and does not restore the same running tab automatically.
- Home: My profile, My prescriptions, Browse medicines, My insurance. Only Profile
  works; other services are disabled Coming later. Separate Sign in to kiosk action.
- Profile is read-only real identity and DD-MM-YYYY DOB; Order history is Coming later.
- QR: local camera frames → decoded payload → backend claim → explicit Terminal
  review → Approve/Reject → status until completed/rejected/expired. Never open scanned
  text as a URL, automatically approve or upload camera frames.
- Camera stops on successful decode, hiding, navigation and logout. Pending status
  polls every two seconds with one request in flight; background work never renews
  Terminal activity. Regenerate QR at the Terminal after expiry as needed.
- Phone testing uses stable Tailscale Funnel HTTPS. No image-picker workaround or custom LAN certificate setup.
  Exact hosts stay in root .env, never VITE_* or browser bundles. The two tunnels
  expose the development apps temporarily; only Kiosk has a local test-password gate.
- Hub receives no Terminal serial/key. Device credentials stay kiosk-server-only.
- Shared API, input/UI and session mechanisms are reused without merging role flows.
  Apps never import each other; camera decoding loads only when requested.
- No product/prescription/insurance/order/payment implementation, profile editing,
  doctor/admin feature, database migration or new backend auth endpoint in this increment.
- Actual phone-camera and configured SMTP inbox delivery require manual verification
  in addition to deterministic browser tests and live local backend smoke tests.

## Hub purchase decisions — 2026-10-16

These decisions supersede the earlier authentication-only, network-wide catalogue,
shared Terminal/Hub cart and disabled Order history notes above. The full project
snapshot is maintained from root requirements separately.

- Browse medicines first asks the customer to choose the collection Terminal; only
  that machine's categories, products, search results and stock are displayed.
  The choice is visible throughout discovery and checkout and may be changed.
- Hub's saved customer basket is separate from every Terminal's session cart. Actual
  Hub basket changes renew its one-day expiry; authentication and read/polling rules
  remain unchanged. Changing location retains unavailable lines with clear issues.
- Collection selection remains memory-only. Reloading discovery asks again; an owned
  payment-return order restores its location from the authenticated backend response.
- Checkout requires a receipt email, prefilled from the customer's identity, and uses
  the current cart version plus an idempotency key. Kashier hosts all test card entry;
  Hub neither captures raw card data nor stores provider credentials in browser code.
- The payment destination must be an HTTPS Kashier test session. Browser return/query
  parameters never prove payment: order data and payment outcomes come from Django.
- My profile includes Order history and saved payment methods. History offers owned
  order details, backend-confirmed outcomes/deadlines, explicit cancellation, and
  Order again with confirmation before replacing a nonempty Hub basket.
- A paid Hub order is collected at its selected Terminal after account sign-in and
  backend ownership/payment/stock/deadline checks. Hub does not dispense or collect.
- The first saved method is created during a Hub purchase in hosted checkout. The
  saved-method screen displays safe brand/last-four/expiry metadata and explains the
  flow; no standalone add-card form or raw card fields exist in H.A.V.E.
- No sensitive mutation is automatically replayed. Unknown outcomes require checking
  Order history; an explicit checkout retry reuses its request key for the unchanged
  cart on the same open screen. Logout clears in-memory UI state and pending work.
- Preserve responsive EN/AR design, separate role/device authentication, existing
  camera/privacy rules and Docker-only development. Test mode remains explicit.

## Hub cart clarification — 2026-10-17

- There is one independent saved Hub basket per customer AND selected collection
  Terminal. Changing machines loads that machine's basket; it does not carry or
  merge the previous location's items. This supersedes the earlier sentence about
  retaining unavailable lines when changing location. Unavailable lines remain
  visible only within the basket to which they already belong.
- No Hub basket is shared with any guest or signed-in Terminal session. Signing
  out preserves saved Hub baskets until their one-day modification expiry.



## Stable HTTPS development — 2026-10-18

The 2026-10-17 temporary Cloudflare setup is retired. Windows Tailscale Funnel
provides stable HTTPS to the existing Docker apps: Hub on 443, Kiosk on 8443.
One private, ignored development/access.local.json stores both exact public origins
and the existing Kiosk access password; no recurring .env address changes or new
connector containers. Terminal keys remain server-side in frontend/.env.
HTTPS cookies/CSRF, debug-page protection, payment verification and session policies
remain enforced. Phone access is public even with Tailscale disconnected; Kiosk
still requires its password. Keep the laptop awake during payment tests.
See [current setup and acceptance checks](../README.md#stable-https-testing-with-tailscale--2026-10-18).
Kashier's actual :8443 return and physical-phone camera/public-access checks remain
manual acceptance, not implied by automated test success.

Updated: 2026-10-18 (shared cart-button design). Hub and Kiosk use the same
icon-only #cart-button with a primary-purple quantity badge when nonempty. Each
changed cart revision gives a 300ms glow while items remain; initial loading and
unchanged polling do not flash. Reduced motion suppresses the glow. Accessible
English/Arabic cart labels and all cart/session/API behavior remain unchanged.

Updated: 2026-10-18 (customer shopping recovery). The existing customer+Terminal
saved Redis basket is now shared with that physical Kiosk. Hub still chooses the
machine first; each picker card shows own saved quantity, disabled state and
private occupancy state. Another valid guest/customer session triggers the
physical-use confirmation; own sessions do not. Unknown usage/cart service is
not presented as free/empty. Picker and stock refresh every 15 visible seconds;
cart versions every two seconds. Actual changes alone renew one-day basket TTL.

Profile attracts attention for paid unexpired collection orders; History receives
a number-only badge and an Unfinished checkouts section. Continue payment and
confirmed cancellation reuse the immutable snapshot/provider session and fixed
deadline. Kiosk-origin purchases resumed in Hub require collection at their
original machine within 24 hours of verified payment. Expired/uncertain attempts
do not blindly restart; newer basket edits remain after payment with a notice.
New provider sessions return through the already-configured Hub handler, never
trust browser success parameters. No browser secrets, new environment variables,
network/DNS changes, or automatic card submission are part of this update.

Updated: 2026-10-18 (checkout-loop fix). Duplicate owned checkout requests return
the existing immutable attempt for explicit recovery, not a misleading stock
conflict. Financial REVIEW_REQUIRED detail screens keep checking read-only status.
Unconfirmed cancellation says verification is pending rather than blaming the
cart. Backend-verified missing creation may expire and release reservations;
provider outages or incomplete evidence never authorize forced cancellation or
another charge. Saved baskets and physical stock are unchanged by unpaid expiry.

Updated: 2026-10-18 (payment attention and local resumption). My Profile highlights
both paid collection and actionable awaiting-payment checkouts with distinct
wording; History shows the combined count only. Expired/review attempts are not
presented as resumable or ready to collect. Hub payment completion still requires
collection. An unpaid attempt explicitly resumed at its assigned Kiosk may dispense
after verified payment while the latest bound local session remains live,
regardless of its original purchase channel. Already-paid collection orders keep
their explicit collection action. No new environment values or migrations.

Updated: 2026-10-19 (separate profile indicators). Ready to collect shows only the
collection count, not total attention. Awaiting payments have a separate amber
bottom-inline-end warning with their own count, mirrored in RTL. Zero indicators
are omitted. History's combined number-only badge, backend counts and polling
remain unchanged. Responsive EN/AR layouts retain account feature styling.

Updated: 2026-10-19 (portrait payment warning). Hub portrait replaces the profile
icon with a warning symbol only when unpaid checkouts exist; no payment sentence
is visible. Landscape restores the ordinary icon and bottom-end payment message/
count. CSS orientation queries switch immediately on rotation, with no data or
session changes. The warning remains an accessible description in portrait.
No unpaid checkouts means the normal icon; collection counts stay separate.

Updated: 2026-10-19 (warning icon background). In portrait, the profile icon's
container uses the soft warning background when the unpaid-payment warning is
present. Normal/landscape profile icons retain their existing purple background.


Updated 2026-11-14: The Hub session-restoration warning has a localized, keyboard-accessible close button. Dismissal clears only the displayed warning.

Updated 2026-11-15 (My prescriptions presentation): Use a clear collection-Kiosk,
medicine-selection and purchase-review hierarchy. Keep signed instructions visible,
make remaining supply prominent and disclose supporting pack/refill balances.
Label per-pack prices and distinguish prescription allowance from selected-Kiosk
stock. Keyboard-accessible Current/Previous views, readable quantity guidance,
phone/RTL layouts and reduced-motion transitions preserve all existing claim,
authorization, checkout and recovery behavior.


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


2026-11-15 — Header cart rendering correction: shared Hub/Terminal cart uses the
official Lucide shopping-cart SVG, centered at 26 px within the existing control.
Solid themed surfaces transition background-color/border/color only, avoiding the
previous gradient-to-solid transition. Counts, click actions and cart policies are
unchanged. Hub refresh renders the official Lucide refresh-cw as inline SVG instead
of an external image mask. Shared icon sources and license live under shared/ui.


2026-11-15 — Bilingual language controls share the existing Advisor vector flags:
Egypt beside Arabic and USA beside English, retaining visible language labels.
Hub's target-language toggle and Terminal's initial language choices use the same
shared component; Advisor appearance and switching behavior are preserved.


2026-11-15 — Hub dashboard uses standard Lucide icons for profile (user-round),
prescriptions (clipboard-list), medicines (pill), insurance (shield-check), and
kiosk login (scan-qr-code). QR camera placeholder uses the same scanner icon.
Existing badges, unpaid warnings, destinations and disabled insurance stay intact.

### Branded Hub recovery decision

An unknown Hub page offers a direct return to the Hub entry. A failed order
read has dedicated recovery when there is no order to show. Payment status
uncertainty on a payment-return page stays within the existing recovery flow.
### Sign-in and checkout feedback

Rejected sign-in credentials clear the phone and PIN. Connection failures and
explicit rate-limit responses preserve entries. Sign-in errors appear in the
desktop intro or directly above the phone field on mobile.

Checkout directs customers to their editable cart when a line is unavailable.
An uncertain payment attempt has a separate Order history action.

### Dashboard collection and history pages

The Hub dashboard opens a single ready order directly at its pickup details.
When multiple orders are ready, it opens the filtered ready list with each
assigned kiosk. Awaiting payment has a separate shortcut. A failed summary
can be retried from the dashboard while account and shopping links stay usable.

Order history reads 20 compact summaries per page. Current and Previous
prescriptions are filtered before paging. Unclaimed references have separate
pagination. The respective detail pages load medicine and receipt information.
Each card in Order history and the filtered ready and unpaid lists opens its
order details from anywhere on the card. Payment and cancellation controls
remain separate actions, and the order link shows a card-wide focus outline.

## Flexible collection pilot update

The default stock reservation ends after 72 hours, with a 60-day pickup window
for newly paid eligible orders, subject to prescription validity. Order History
shows the current deadline. An order can be collected over several kiosk visits.
Hub shows pickup locations, remaining packs and refunds for uncollected packs.
Regeneration of a pickup QR is limited to once every ten seconds for that order.

On a paid order with flexible collection, Collection settings shows the stock
reservation and pickup deadline as two live, directly labelled countdown rings.
The dialog opens from the settings button, respects reduced motion, and shows
informational copy about reservation exceptions.
## Stock reservation requests

For a paid flexible order with packs left to collect, the customer can request
an extension or ask to reserve available packs again at the original kiosk.
Only one request can await review. Approval starts a fresh hold within the
recorded pickup deadline and permits a later request. Refusal ends requests
for that order. Hub shows the decision and the packs covered by approval.
