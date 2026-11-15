# Advisor v1 implementation agreement

## Registration redesign — 9 November 2026

This section supersedes the earlier single-page registration and editable identity
letterhead descriptions. The approved registration has four steps: bilingual doctor
and clinic details; account with SMS/email proof; professional images; review/submit.
Medical school remains manual text for this increment, not verified directory data.
Arabic/English names and clinic details are required; specialty is optional and
not an applicant-required field. Nationality and country of graduation are separate.

Required evidence: graduation image; Egyptian ID front/back or foreign passport
identity page; Syndicate-card image. Practice-licence image and its expandable
number field are optional. Syndicate Registration Number is separate and optional;
the Owner may transcribe it. No checklist gates approval. No additional documents,
selfies, liveness or OCR are included. Owner review offers private zoomable images
beside submitted details and optional professional metadata.

Document capture includes approximately 50%-transparent framing guides, retake/use
photo and upload fallback. Still JPEG/PNG/WebP are capped at 10 MiB per file,
decoded/validated, orientation-normalized and stripped of metadata. Account proof
creates only a seven-day private draft. Authenticated resume offers a welcome-back
modal with saved age, Continue application and Start over. Final submission alone
creates/notifies a pending application, with an idempotent action ID.

New interfaces live under `/api/v1/auth/doctors/registration/`: `start/`, `verify/`,
`resume/`, `current/` (GET/PATCH), `restart/`, `documents/{kind}/` (GET/PUT/DELETE),
and `submit/`. A scoped HttpOnly cookie authenticates draft access; mutations
require CSRF. The legacy signup endpoints cannot bypass final document submission.
Owner verification reads/updates and image retrieval live beneath the existing
private `/api/v1/auth/owners/doctors/{id}/verification/` boundary.

Evidence is stored outside public media at `DOCTOR_VERIFICATION_ROOT` (development:
ignored `backend/private_verification`, persisted by the backend bind mount).
Approved evidence lasts for the account lifetime. Rejection erases it; abandoned
drafts expire seven days after creation; file replacements/deletions are retryable.
The worker checks cleanup every minute independently of Owner sign-in. Production
must provision durable protected storage and validate retention, backup expiry and
applicable legal obligations before accepting real credentials.

Approved doctors may edit verified phone (successful new SMS proof revokes sessions),
specialty, and bilingual clinic name/address through the existing letterhead/account
area. Other identity/education fields are locked. Account ID, approval and MFA survive
phone changes. New PDFs use stored bilingual profile details and English-side LTR
identifiers; historical snapshots remain unchanged. Free-text contact line and clinic
logo remain editable. No signing MFA or freshness requirement is added.

The authorized one-time pre-redesign doctor cleanup requires a verified backup,
exact dependency/count preview, and stops on unexpected references. It deletes the
selected four doctor test accounts and their two prescriptions/dependencies, not
Owners, Customers, inventory, orders or shared Redis state. Acceptance documents
must be fictional and use isolated test databases. Record execution evidence in
the dated verification report rather than assuming this agreement proves success.

Approved 8 November 2026. The doctor sees the patient in person at a clinic or
hospital and issues through Advisor. V1 finishes at issuance and optional PDF
download. Remote consultation remains a future design idea. Patient claiming,
purchase, reservation, partial fulfilment and collection follow separately.

## Access and workflow

Reuse doctor registration with sequential SMS/email verification, Owner approval,
MFA enrollment/sign-in and recovery. Pending/rejected/blocked states follow the
existing account contracts. Approved active doctors use New prescription,
My prescriptions and Clinic letterhead. Advisor supports Arabic/English and RTL.

Exact-phone lookup returns minimum patient identity only. Doctor confirms it or
enters the identity manually. The original canonical phone and issued identity
are retained; lookup does not claim a prescription or create an account. Every
medicine must be active and in the explicit prescribing allowlist. Reviewed Rx
and OTC medicines may be included independently of machine stock. Default
eligibility is denied. Controlled/narcotic medicines remain excluded.

Issue includes verbatim instructions, authorized pack quantities, refills
(default zero) and expiry. Signing uses the existing valid doctor session with no additional authenticator
challenge or signing freshness timer. Atomic issue, revocation and replacement operations
have idempotent request IDs. Signed clinical content is immutable. Correction
signs a replacement and revokes the original together. Only the issuing doctor
may read or act on the record. Logout clears in-memory patient data and drafts.

## PDF and branding

An optional formal A4 PDF is generated server-side from the signed snapshot.
Each doctor may configure one clinic logo, header alignment and contact line.
The registered clinic name/address, doctor identity and letterhead are captured
at issuance so later edits do not change historical copies. AutoPharm branding
is fixed. Bilingual labels accompany English medicine details. Patient names and
clinical instructions remain verbatim. Multipage copies repeat the reference
and page number. A blank handwritten-signature space appears once at physical
bottom left on the last page. Reprints of revoked records visibly show Revoked.

Logo upload validates image type, dimensions and size. Private clinical files
require authentication and must not use public media URLs. PDF failure leaves
the issued prescription available. Page-memory drafts warn before departure and
never use persistent browser storage. Telemetry excludes patient/clinical data.

## Verification

Verify approval/MFA/recovery, ownership, blocked accounts, wrong-patient lookup,
unregistered issuance, allowlist enforcement, stale authentication, duplicate and
uncertain issue requests, concurrent revoke/replace, snapshot immutability and
PDF authorization. Render single/multiple-page fictional records, long Arabic
instructions, mixed-language names, no logo, changed logo and revoked copies.
Review desktop/mobile and RTL. Run the existing backend/frontend regressions,
schema validation and migration checks. Record observed results in readiness
evidence. External provider and physical signature acceptance remain explicit.

## Structured medication instructions - 8 November 2026

**Advisor structured instructions — 2026-11-08:** Each medicine supports structured directions, custom verbatim text, or explicit no instructions recorded. Structured directions separate amount per dose, specific Cairo daily times / hourly intervals / daily frequency / selected meals / once only / as-needed use, food relation, treatment duration, and optional notes. As-needed use records a reason, minimum interval and maximum doses per 24 hours. Dose units are fixed from the stored catalogue dosage form, never manually entered or clinically calculated; unknown forms use custom instructions. Treatment duration is distinct from prescription validity. Persist signed dosage snapshots and bilingual rendered directions; preserve historical prescriptions unchanged.

The editor reveals schedule-specific fields progressively and collapses optional notes. Dose units are read-only catalogue labels. No dose advice, reminders or dispensing logic is added.

## Follow-up refinements - 8 November 2026

Dose steppers use whole-unit increments for countable units and 0.1 mL for liquids; manual fractional amounts remain available. Clinic logo upload allows 2 MiB PNG/JPEG, validates 16–2000 pixels per side, and normalizes to at most 640 pixels for private storage. Both the browser preview and formal PDF show a spaced clinic logo. Structured instructions already persist in PostgreSQL on prescription lines and in immutable signed snapshots.

**Future idea — Hub medication reminders and tracking, design pending (2026-11-08):** Customers should be able to view their safely claimed prescriptions, receive medication reminders, and track their own medication-taking records. Reuse persisted structured prescription instructions and immutable signed snapshots. Consent/notification permissions, timezone and start-date handling, as-needed/one-time schedules, taken/skipped/snoozed states, correction/revocation and treatment changes require a separate design agreement. A reminder or self-reported taken record is not proof of ingestion. Do not infer patient ownership solely from a matching phone or implement reminders in this Advisor change. Prescription validity and treatment duration remain distinct.

## Prescription header and education - 8 November 2026

**Advisor prescription header — 2026-11-08:** The PDF header uses fixed three-column layout: clinic logo above English/Arabic Dr. display names and clinic name in the centre, English professional details on the left, and Arabic professional details in bundled Ruqah on the right. Optional bilingual letterhead fields are authored by the doctor, snapshotted on issuance, and never automatically translated; registered text is the legacy fallback. Remove the old top-left AutoPharm/reference label; retain body reference, multipage traceability and final-page bottom-left signature. Use the official AutoPharm image logo from docs/Logos/AutoPharm logo.png in the upper-right header, above the Arabic details. Both languages appear together in each PDF; do not create separate language PDFs or replace the image logo with a text wordmark. New Advisor registrations ask for medical school/university graduated from; existing unknown values remain blank, overseas institutions are supported, Owner review can view the field, and rejection erases it. Institution text does not establish prescribing authority.

This fixed header supersedes the previous selectable whole-header alignment. Backend alignment fields remain compatible for old records. The approved Ruqah font is bundled with its OFL licence. Private clinic logos and signed clinical content retain their original snapshots.

## Advisor visual redesign — 14 November 2026

Advisor uses a modern clinic presentation with AutoPharm purple, a compact confirmed-patient strip, desktop medicine finder beside prescription editing, collapsible medicine lines and mobile date filters. Light, Dark and System preferences apply to access and workspace screens. Only the appearance preference is stored in the browser.

Medicine and prescription-history searches update after a 300 ms pause. Patient lookup runs automatically for a complete phone number and still requires explicit identity confirmation. Editing the phone clears the previous identity. Independent search generations discard superseded responses and results arriving after unmount. Existing exact-phone matching, permissions and signing contracts remain authoritative.

Verification passed the Advisor build/typecheck, 18 affected unit/translation tests and 22 existing/new browser cases. Three additional focused browser cases passed for stale medicine results, appearance persistence and the screenshot review set. Fictional fixtures exercised registration, recovery, profile changes, issuance, correction, revocation and letterhead actions. Screenshots under frontend/test-results include advisor-modern-review.png, advisor-modern-arabic.png, advisor-modern-editor-light.png, advisor-modern-letterhead.png and advisor-modern-dark-390.png. Backend behavior and physical-phone camera acceptance were outside this frontend verification.

### Patient picker and bounded medicine search — 14 November 2026

This supersedes automatic exact-phone autofill in the preceding redesign notes. Approved doctors may search by an Egyptian mobile prefix of at least six local digits. A new authenticated, non-cacheable POST patient-search/ interface returns at most five names and canonical phone numbers, using the existing doctor/source lookup rate limits. Selection invokes the exact lookup to load date of birth. Explicit patient confirmation remains required. New patients can be entered manually.

Patient phone entry accepts digits only and uses the numeric keyboard. Arabic digits and formatted pasted numbers are normalized for entry. The appearance control is an accessible icon/text radio group with keyboard navigation. Profile identity surfaces use Advisor theme tokens. Medicine results use a fixed-height scrolling grid across the available width before the first medicine is added, then a compact finder beside the editor. Search buttons have been removed from the patient and medicine finders.

Verified with 14 prescription backend tests, validated OpenAPI and regenerated types, Advisor typecheck/build, 18 unit/translation tests, and 25 Advisor/registration browser cases. The browser cases include numeric entry, multiple patient choices, keyboard selection, clearing identity on phone changes, fixed result height, and dark-profile rendering. Screenshots are frontend/test-results/advisor-premium-results.png and advisor-premium-profile-dark.png.

### Patient confirmation and dark surfaces — 14 November 2026

Patient confirmation enables only when the selected or manually entered identity has complete names, a valid non-future date of birth and a complete Egyptian mobile number. Phone formats are checked against the same accepted mobile prefixes as the backend. Incomplete and invalid manual entries keep confirmation disabled.

The instruction preview now uses paired Advisor background/text tokens. Input, registration and feedback surfaces follow the chosen appearance. The prescription paper preview retains white paper and dark text in both themes. Medicine results permit scroll chaining at their boundaries so page scrolling continues naturally. Regression coverage measures instruction-preview contrast above 4.5:1 in English and Arabic and exercises empty, selected, incomplete, valid manual and future-date confirmation states.

### Accepted audit fixes and contextual help — 14 November 2026

Pending patient lookup blocks confirmation and review. Patient changes close an open review and clear confirmation, and issuance checks confirmation again before creating a new signed action. Meal-based instructions require at least one selected meal before review.

Letterhead and profile changes participate in navigation and page-exit warnings. Logo uploads update saved metadata while preserving unsaved contact-line and alignment edits. Arabic operational errors have localized network, rate-limit, conflict and validation feedback. Authenticator enrollment renders the backend provisioning URI as a local QR code using the same QR library as Kiosk, alongside manual setup-key entry.

Contextual information icons explain authorized packs, refills, prescription expiry, patient lookup, contact-line text, corrected replacements, instruction format, dose amount, schedule, meal timing, duration and as-needed limits. Popovers open on hover, keyboard focus and tap, close on Escape or outside interaction, and stay within the phone viewport. Help supplies workflow explanations without proposing medicines or doses.

### Information-popover presentation — 14 November 2026

Information panels size to the complete explanation with visible overflow and no internal scroll area. Their measured height determines placement above or below the information icon. A directional circular reveal opens from the anchor, text sharpens into view and dismissal withdraws toward the anchor. Reduced-motion mode removes these effects. A click or tap pins the explanation until outside interaction or Escape. Repeated interaction tests cover English/Arabic and both themes at 1440, 390 and 320 pixels, including 320×568 viewport bounds.

### Advisor motion and mobile navigation — 14 November 2026

On phones, the header contains branding and an account button. The three existing destinations remain labelled in a bottom navigation bar with safe-area spacing. Account controls group the doctor identity, appearance, language and sign-out. Outside interaction and Escape dismiss this panel, with Escape restoring focus to its button.

Navigation surfaces uncover from an edge, medicine cards reveal in a short sequence, confirmation and result feedback use a brief border/shadow highlight, and dialogs use a focus reveal. Theme changes use the browser View Transition API with a circular reveal from the selected appearance control, falling back to an immediate change where unsupported. Existing action results remain immediate. Reduced-motion preferences suppress these effects. Tests verify input preservation through theme/language changes and keyboard return from account controls at phone sizes.

Verification passed the 32-case Advisor/registration suite, followed by ten targeted cases covering registration, the new mobile navigation and reduced-motion behavior. Advisor build/typecheck and 18 unit/translation checks passed. Screenshot frontend/test-results/advisor-mobile-navigation-ar.png records the compact Arabic phone layout.

### Compact controls and phone layout corrections — 14 November 2026

Clinic-logo persistence appears as an inline checkmark and Saved beside its heading. History uses an aligned search/status/action toolbar and an animated, independently expanding date tray; active dates remain visible when collapsed. Phone date fields stack and constrain their native control widths. Auth secondary actions have explicit internal padding, and the mobile account close button sits at the panel's top corner.

Medicine headers give the name and strength clear hierarchy and group removal beside the collapse affordance. All prescription numeric editors share labelled plus/minus controls, retain empty input while editing, and normalize valid values on blur. Integer fields step by one; liquid dose controls step by 0.1 mL while retaining manual fractional entry. Required fields, limits and numeric API payloads remain enforced. The language switch includes locally rendered USA/Egypt flag vectors, with its text label preserved.

Verification: Advisor typecheck/production build, 18 unit/translation tests and all 37 Advisor/registration Chromium browser cases passed. Four focused WebKit cases also passed for editable numbers, filter/date containment, mobile account/navigation and auth-button padding. Screenshots were inspected at desktop and phone widths. WebKit is browser-engine evidence; physical iPhone Safari acceptance remains separate.

### Unified duration and medicine actions — 14 November 2026

Treatment duration groups its count and days/weeks selector into one joined surface; until-date and ongoing choices remain available. Incomplete medicine instructions have an explicit amber warning. Removal lives in a separate footer, while the header's circular affordance expands/collapses the line. History date filters now start closed at every viewport size and retain their active-date summary. The mobile account close control uses a centered SVG instead of a font-dependent multiplication glyph; WebKit regression checks measure its horizontal and vertical center.

Verification: Advisor typecheck/build and 18 unit/translation checks passed, with focused WebKit tests for duration, warnings, initially collapsed filters and centered close-icon geometry. The full Advisor/registration Chromium suite was rerun for this increment.

### Duration contrast and visible removal — 14 November 2026

Narrow the duration counter relative to its unit selector. Native select options use explicit paired theme colors to prevent pale text on white option menus. Show the amber incomplete-instruction indicator only when the medicine is collapsed; hide it while expanded. Replace footer removal with an always-visible, accessible red X at the physical top-right of the medicine card, separate from expand/collapse.

### Mobile medicine search overlay — 14 November 2026

Phone medicine results render in a floating portal above page content, reserving no results height in the finder. Nonblank queries show loading, matches, errors or a completed no-match state; blank queries show no popup. Selection clears the query on every device. Outside taps, Escape and clearing dismiss the phone popup; refocusing a nonblank query reopens it. Results retain pagination and use available visual-viewport space. Desktop retains its full-height finder. Verified Advisor build/typecheck, three focused Chromium cases and the mobile overlay case in WebKit.

### Compact below-field mobile suggestions — 15 November 2026

Keep medicine suggestions anchored six pixels below the search input, capped at 224px with compact rows and internal scrolling. When the focused input leaves insufficient room, scroll the page to make space rather than shifting suggestions over the field. Follow visual-viewport resize/scroll events and use 16px mobile input text to avoid Safari focus zoom. Preserve outside dismissal, empty/no-match distinction and selection clearing. Advisor build/typecheck and two focused cases in both Chromium and WebKit passed, including 844px and 460px phone viewport heights. Physical iPhone keyboard behavior remains a device acceptance check.

### Dedicated mobile medicine search — 15 November 2026

Supersedes the floating phone dropdown. A Search medicines launcher opens a full-screen native modal with Back, a fixed search field and a clear action. Results scroll independently beneath it; the screen follows visual-viewport height while the keyboard is present. Background content is inert and its scroll position is preserved. Back keeps the draft query and prescription unchanged. Adding closes search, clears the query on every device and scrolls to the newly added medicine. Blank search shows an instructional hint; a finished unsuccessful query shows no matches. Desktop retains its existing finder. Focus remains in the search field while results update and Escape returns to the workspace. Physical iPhone keyboard acceptance is distinct from automated WebKit checks.

Verification for the dedicated search screen: 41 Advisor/registration Chromium cases, two focused WebKit cases, 19 unit/translation checks, and Advisor typecheck/production build passed. Reviewed the reduced-height mobile screenshot. Automated viewport reduction does not reproduce the physical iPhone keyboard; that final device check remains user-operated.
