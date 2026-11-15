# Prescription purchasing and express pickup readiness

Implementation recorded on 15 November 2026. Product decisions are in the
[prescription and pickup agreement](../hub-prescriptions-pickup-contract.md).

## Delivered behavior

Hub supports explicit verified-phone claims, current/history detail, prescription
pack/refill balances, partial selections and the existing hosted checkout.
Paid collection orders offer a three-minute pickup QR. The idle Kiosk accepts a
keyboard-wedge reader or code entry, requires collection confirmation and offers
optional PIN sign-in after collection or Not now. Paid contents stay fixed.
Refunds follow existing verified payment services.

PostgreSQL was backed up privately before the two additive migrations were applied.
Existing customer, catalogue, inventory and order rows were preserved. Fictional
acceptance records were created only in the separate test database.

## Verification evidence

- The complete backend suite passed 505 tests before the final account-revocation
  hook. Subsequent targeted runs passed 165 purchase/account tests and 16 final prescription/pickup tests.
- Purchase tests include allowance conservation, partial supplies, refill boundaries,
  changed-payload retries, invalid paid prescriptions and duplicate/expired codes.
- Concurrency tests verify one allowance hold across machines, one dispense after
  concurrent confirmations and a consistent revoke-versus-collect outcome.
- All four frontend typechecks and production builds passed. Existing Vite chunk-size
  advisories remain. Hub/Kiosk/shared/tooling unit checks passed 149 tests. The final bilingual-resource pass covered 12 checks after pickup translations were moved into their own locale directory.
- The affected browser run passed 57 cases and skipped five opt-in live fixtures.
  Its one dashboard layout timeout passed when rerun independently. The nine new
  prescription/pickup UI cases also passed together in Chromium and WebKit, including Arabic phone layout and QR expiry.
- The new real frontend/backend acceptance passed through claim, controlled provider
  confirmation, pickup-pass issue and idle Kiosk collection. The backend then asserted
  COMPLETED and exactly two packs removed, and destroyed the isolated test database.
- The expanded OpenAPI schema validated without warnings and generated shared types.

## Remaining manual acceptance

Present a real phone code to the intended Kiosk QR reader configured as a keyboard
wedge with Enter suffix. Verify readability, duplicate scans and idle-screen entry.
Complete a user-operated Kashier sandbox purchase through this prescription selection
and inspect the return, receipt and any refund outcome. Physical dispensing remains
the project's deliberate simulation. Historical user-verified checkout/camera checks
remain recorded in earlier reports and do not replace this new-workflow acceptance.

## Review entry points

Open Hub, choose My prescriptions, claim a reference and select the machine and packs.
After test payment, open the order and choose Show pickup code. At an idle Kiosk,
present the code to the reader or use Scan pickup code for explicit entry. Confirm
Collect order or choose Not now. Both branches offer normal PIN sign-in and Finish.

Final device-credential rotation coverage rejects a request authenticated before its device credential changed, even when it presents a newly issued pass. Pickup passes can be explicitly regenerated while displayed, including after Not now has dismissed the earlier pass.


## Repeat the isolated browser acceptance

Use two PowerShell terminals in the repository root. In the first, start the
opt-in fixture. It waits up to three minutes for browser completion.

```powershell
docker compose exec -T -e PRESCRIPTION_BROWSER_LIVE=true backend python manage.py test apps.prescriptions.test_customer_browser --noinput
```

When `/tmp/prescription-browser-ready.json` exists in the backend container, copy
its fictional fixture metadata and run the browser in the second terminal.

```powershell
docker compose cp backend:/tmp/prescription-browser-ready.json frontend/test-results/prescription-browser-ready.json
docker compose cp frontend/test-results/prescription-browser-ready.json kiosk:/tmp/prescription-browser-ready.json
docker compose exec -T -e E2E_DOCKER=true -e PRESCRIPTION_BROWSER_LIVE=true kiosk pnpm exec playwright test tests/prescriptions-live.spec.ts
```

After a passing browser result, signal completion so Django verifies final stock
and removes the test database. On a failed run, use `passed=False` instead.

```powershell
docker compose exec -T backend python -c 'import json; from pathlib import Path; Path("/tmp/prescription-browser-done.json").write_text(json.dumps(dict(passed=True)))'
```
