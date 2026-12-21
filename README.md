# H.A.V.E — Django backend

Current implementation checkpoint — 9 November 2026: Hub/Kiosk purchasing,
the private Owner workspace, and Advisor registration and in-person prescription
issuance are implemented. See the [Advisor registration verification](docs/verification/2026-11-09-advisor-registration.md),
[Advisor v1 verification](docs/verification/2026-11-08-advisor-v1.md),
[Admin readiness](docs/verification/2026-11-07-admin-readiness.md),
[Admin redesign verification](docs/verification/2026-11-07-admin-redesign.md), and
[current Admin agreement](docs/admin-implementation-contract.md).
The [6 November readiness report](docs/verification/2026-11-06-readiness.md)
and [requirement checklist](docs/verification/2026-11-06-checklist.md) describe the
earlier shopping foundation, rather than the complete current implementation.
Hub QR scanning now authorises Terminal login automatically without a confirmation
tap; the existing server-side approval and completion checks remain enforced.

The backend includes owner authentication, customer signup, Hub login/refresh/logout, and Terminal guest/customer sessions. PostgreSQL, Redis, and Django run through Docker Compose.

## Bug-fix checkpoint — 2026-10-17

The latest purchase/separate-cart checkpoint below supersedes historical shared-cart
notes. Successful Terminal PIN/QR login now discards guest items; the customer starts
with an empty session basket while Hub baskets remain independent. Confirmed checkout
validation failures release unpaid reservations; uncertain outcomes are reconciled
without creating another charge. No public-to-local payment-return bridge is included.
The later free HTTPS testing section replaces the historical local return URL.

Private `.env`, Cloudflare `.dev.vars`, `.wrangler` state, credentials, database dumps
and generated build/test output are Git-ignored. Deployable source configuration is
not ignored. Hosting on Cloudflare is not configured by this update: the local Vite
device proxy and Docker backend/worker still need an explicit deployment arrangement.

## Hub catalogue and shared cart — 2026-10-15

Hub and kiosk now browse the PostgreSQL catalogue. Hub shows timestamped, network-wide advisory stock without a Terminal picker; kiosk shows its own machine. One Redis cart per customer is shared across both, expiring one day after an actual change (`CART_DATA_EXPIRY=86400` in root `.env`). Guest baskets remain temporary. Logout clears local identity but preserves saved baskets; conflicting guest/saved baskets require a choice immediately after Terminal login. No new migrations are needed for this update. Purchasing, paid orders and Terminal collection remain unimplemented requirements.

Start the apps with `docker compose --profile frontend up -d --build`. Open Hub at http://localhost:5174 and kiosk at http://localhost:5173. For purchase/phone HTTPS testing, follow the [stable HTTPS procedure](frontend/README.md#stable-https-testing-with-tailscale--2026-10-18). The catalogue/cart code map and manual cross-app tests are in the increment guides and frontend README.

## Start locally

From your cloned repository's root folder, with Docker Desktop running:

1. Copy `.env.example` to `.env` if you do not already have one. Never overwrite an existing `.env`.
2. Set `POSTGRES_DB`, `POSTGRES_USER`, and a private `POSTGRES_PASSWORD` in `.env`. These initialize your own local PostgreSQL database; they do not need to match another collaborator's credentials.
3. Build the backend and generate your own Django secret:

```powershell
docker compose build backend
docker compose run --rm --no-deps backend python -c "import secrets; print(secrets.token_urlsafe(64))"
```

Paste the generated value into `DJANGO_SECRET_KEY` in your private `.env`. Do not commit it. The command only generates a key; it does not run migrations or start dependencies.

4. Start the services:

```powershell
docker compose up -d --build db redis backend
docker compose exec backend python manage.py check
```

Open http://localhost:8000/api/docs/ for Swagger or http://localhost:8000/api/v1/health/ for the health endpoint. The root `/` is not an application route.

The root `.env` supplies database credentials and the Django secret. Keep it private. PostgreSQL is at `localhost:5432` for SQLTools and `db:5432` inside Docker. Compose overrides Redis to `redis://redis:6379/0` inside the backend. Docker installs the locked backend dependencies; no Windows Python environment is needed.

Pending migrations are applied automatically before Django starts. Existing database data is preserved. Linux dependencies are installed from `uv.lock` into `/opt/venv`, separate from your Windows `.venv`. This is a localhost-only development server, not a production deployment.

Each collaborator has an independent database with the same schema, not a copy of another person's rows. Use customer signup and the private `provision_owner` / `provision_terminal` commands in [AUTH_GUIDE.md](backend/AUTH_GUIDE.md) to create fictional test data. Terminal keys are generated once by provisioning; an arbitrary `.env` variable does not create or authenticate a Terminal.

Database initialization variables apply when the PostgreSQL volume is first created. Changing them later does not rename an existing database or change its stored password. Do not delete a volume containing data you need.

## Everyday workflow

```powershell
docker compose up -d db redis backend
docker compose logs -f backend
docker compose stop
```

No virtual-environment activation is needed for Docker commands. Do not start a second server on port 8000. Code edits are mounted into Docker and Django reloads them. Rebuild after dependency or Dockerfile changes. Recreate the backend after changing environment variables:

```powershell
docker compose up -d --force-recreate backend
```

`docker compose down` preserves PostgreSQL data. `down -v` deletes its volume; it is not a normal restart command. Frontend services are enabled through the `frontend` profile; kiosk and Hub authentication/catalogue integration is implemented. Advisor provides in-person prescription issuance and optional clinic-branded PDF downloads. Admin provides the private Owner workspace.

Run authentication tests inside Docker:

```powershell
docker compose exec backend python manage.py test apps.accounts.tests apps.terminals.tests config.tests
```

Read [AUTH_GUIDE.md](backend/AUTH_GUIDE.md) for Swagger/Postman walkthroughs. Mock SMS codes appear in `docker compose logs -f backend`. Ctrl+C exits log-following without stopping the backend. Start the services together through Compose; the backend needs db and redis running.

## Design references

For code ownership and where to add the next feature, read the [backend code map](backend/CODE_MAP.md).

- [Requirements](01-requirements.md)
- [Technology stack](02-technology-stack.md)
- [Approved diagrams and ERD](docs/diagrams/have-design-index.md)
- [Contributing](CONTRIBUTING.md)

Stop any Windows `manage.py runserver` before starting the Docker backend to free port 8000. After dependency or Dockerfile changes, run `docker compose up -d --build backend`.

## Kashier sandbox purchases — 2026-10-17

Hub now selects a collection Terminal before Browse medicines. Hub carts are separate by customer/machine; Terminal carts belong only to their session. Cart Continue opens Kashier TEST checkout. Saved cards are first saved during Hub purchases; signed-in Terminal customers require one. Guests supply receipt email and mandatory simulated printing. Payment/dispensing are test-only.

Orders and allocated stock reservations are durable PostgreSQL records. Paid Hub orders must be collected from their chosen machine within 24 hours; expiry releases allocations and queues a full refund plus email notices. An order-worker handles reconciliation and retries without holding stock locks over provider/SMTP requests.

~~~powershell
docker compose exec backend python manage.py migrate
~~~

Root .env retains KASHIER_DEFAULT_TEST_KEY, KASHIER_SECRET_KEY and KASHIER_MERCHANT_ID. Public payment origins come from private development/access.local.json. See the stable HTTPS instructions below and [the purchase test walkthrough](backend/AUTH_GUIDE.md#kashier-test-purchases-and-collection--2026-10-17). Never enter real card data in this prototype.


## Stable HTTPS development — 2026-10-18

The 2026-10-17 temporary Cloudflare setup is retired. Windows Tailscale Funnel
provides stable HTTPS to the existing Docker apps: Hub on 443, Kiosk on 8443.
One private, ignored development/access.local.json stores both exact public origins
and the existing Kiosk access password; no recurring .env address changes or new
connector containers. Terminal keys remain server-side in frontend/.env.
HTTPS cookies/CSRF, debug-page protection, payment verification and session policies
remain enforced. Phone access is public even with Tailscale disconnected; Kiosk
still requires its password. Keep the laptop awake during payment tests.
See [current setup and acceptance checks](frontend/README.md#stable-https-testing-with-tailscale--2026-10-18).
Kashier's actual :8443 return and physical-phone camera/public-access checks remain
manual acceptance, not implied by automated test success.
## Customer shopping recovery — 2026-10-18

Customer carts are now shared per customer **and selected Terminal**, not per app.
Guests remain session-only. Sign in again after a Kiosk reload to recover the saved
machine basket; no authentication or sensitive draft is stored in browser storage.
Profile highlights paid orders awaiting collection; History lists unfinished
checkouts separately with Continue payment and Cancel checkout.

Apply the additive migrations and restart the existing services:

~~~powershell
docker compose exec backend python manage.py migrate
docker compose restart backend order-worker
docker compose --profile frontend up -d
~~~

No new environment variables, credentials or networking changes are required.
New Kashier sessions return through the existing Hub HTTPS origin, then the
authorised app; existing provider return URLs still work. Both configured app
origins must remain available. Follow [the new regression walkthrough](backend/AUTH_GUIDE.md#customer-shopping-recovery--2026-10-18).
Public Funnel DNS is an unresolved external limitation, not fixed by this increment.

## Kiosk payment continuation — 2026-10-18

Successful Kiosk payments now offer **Continue session / End session**. Continue
reconnects only the same still-valid session; expired/replaced sessions still
require sign-in. Completing an unpaid checkout resumed at its assigned Kiosk
dispenses there while that session is live. Completing through Hub requires
collection. My Profile and the number-only History badge include awaiting-payment
attention, without calling unpaid orders ready to collect.

No migration or .env update is needed. Restart `order-worker` after updating the
code, keep the existing apps/backend running, and follow the new payment-return
walkthrough in [the testing guide](backend/AUTH_GUIDE.md#payment-return-continuation--2026-10-18).

## Expanded Admin workspace — 2026-11-07

H.A.V.E Admin now provides the privately provisioned Owner workspace: doctor review,
customer support, guarded payment/receipt recovery, catalogue/images, inventory,
individual Kiosk maintenance, technical monitoring and privileged activity.
At that checkpoint, Advisor UI and prescriptions were the next independent
milestone; the 8–9 November Advisor reports above document their implementation.

Open `http://localhost:5176`, or the exact private HTTPS `ownerPrivateOrigin` on
port 9443 from `development/access.local.json`. Admin uses Tailscale **Serve**, not
public Funnel; Hub 443 / Kiosk 8443 mappings stay unchanged. Public app proxies block
Owner/internal APIs and strip Owner session cookies. Owner sessions expire after
ten inactive minutes or two hours total; dashboard polling does not renew them.

The private mapping is `tailscale serve --bg --https=9443 http://127.0.0.1:5176`.
Add only the exact `ownerPrivateOrigin` from the example configuration; keep the
existing public mappings and Kiosk access password.

Rebuild updated dependencies with `docker compose --profile frontend build`, review
`docker compose run --rm --no-deps backend python manage.py migrate --plan`, then
apply the additive migrations and start the existing services. Keep existing
database/Redis volumes and private files. Uploaded media persists in `backend/media`.
No migration resets stock, orders, baskets, credentials or application history.

The separate [Windows host agent](infrastructure/host-agent/README.md) provides real
host/container measurements and fixed, journaled controls. Start it with
`infrastructure/host-agent/start-host-agent.ps1`; it runs hidden with private
`development/host-agent.local.json` and matching root `.env` `HOST_AGENT_TOKEN`.
It requires no Owner sign-in to collect. Docker Desktop handles daemon/core recovery.
Do not delete its journal to retry an uncertain action.

The Docker backend serves the host agent's private WebSocket through ASGI. Its
health check reuses successful API response evidence for ten seconds and probes
the local health endpoint once that evidence expires. After updating the backend
image, restart the Windows host agent to adopt the WebSocket transport.

Read [the Admin guide](docs/admin-implementation-contract.md),
[integration contract](docs/admin-implementation-contract.md) and the dated
[verification evidence](docs/verification/2026-11-07-admin-readiness.md).

The approved Admin redesign adds external stock transfers, the mapped 24-position
Inventory cabinet, financial charts and independent Kiosk indicators. Technical
has Health, Usage, Incidents and Service Controls. See the
[redesign evidence](docs/verification/2026-11-07-admin-redesign.md) and
[design agreement](docs/admin-implementation-contract.md).
## Advisor registration update — 9 November 2026

Advisor now uses the four-step bilingual registration and private verification
workflow described in [the Advisor agreement](docs/advisor-v1-contract.md).
See the [registration verification report](docs/verification/2026-11-09-advisor-registration.md)
for completed checks, the backed-up authorized doctor-data cleanup and remaining
phone-camera acceptance.
Verified applicants can resume a private draft for seven days; final submission
alone enters the Owner review queue. The private Admin Doctor panel displays
zoomable evidence and optional professional identifiers. Approved doctors manage
clinic details and verified phone changes within Clinic letterhead.

Professional images live in ignored `backend/private_verification`, outside
public media, and persist through the backend bind mount. Hosted deployments must
provide durable private storage at `DOCTOR_VERIFICATION_ROOT` and a reviewed backup
and retention policy. The order worker performs bounded draft/deletion cleanup
every minute; `python manage.py cleanup_doctor_registrations` is the explicit
maintenance command. Use fictional documents in isolated tests.


Hub prescription location cards use lazy Leaflet maps (purple pins and visible OSM
attribution). Rebuild the frontend image after pulling dependency changes. The
nearest full-supply kiosk notification requests device location only after consent;
customer coordinates remain in the browser. See the [prescription agreement](docs/hub-prescriptions-pickup-contract.md).

Hub paid order details put the collection countdown and pickup code above the
assigned kiosk map. The purchase summary includes the total and receipt email.
Verified payment consumes the matching cart version after commit. The order worker
retries interrupted cleanup, and newer basket edits are preserved.

Terminal My prescriptions is available after customer sign-in. See the Terminal
requirements and docs/verification/2026-11-15-terminal-prescriptions.md for UI,
API, privacy and controlled acceptance evidence.

Terminal checkout update (16 November 2026) embeds Kashier TEST payment with a
visible cancellation control and repeated, server-authorized checkout extensions.
See the latest Terminal decisions in frontend/CODEX-Increment-2.md for timing,
PIN verification and late-payment handling.

### Brand kit and recovery pages

The four apps use the shared H.A.V.E marks and locally bundled Plus Jakarta Sans.
Loading feedback starts immediately in the pending button or content area.
Sign-in failures use a shared tinted alert with an error accent, with a compact
version on phones. Hub translates an active sign-in error when the language changes.
Order and prescription details use the supplied sad mark for closed outcomes,
including cancellation and expiry. Reduced-motion settings show the settled frown.
Rebuild the shared frontend image after changing the brand package exports or font
dependencies. The corporate build emits English and Arabic 404 documents.
The preview server returns them with HTTP 404. Configure the public static host
to serve the corresponding document for unknown paths when deploying the site.

### Frontend maintenance and monitoring

In **Admin → Technical → Service controls → Frontend maintenance**, start a
maintenance window for Hub, Terminal, Advisor or Admin. Wait for **In maintenance**
before stopping that frontend. Hub lets existing checkouts reach their result or
original deadline. Terminal clears idle machines first and lets protected visits
and authorized pickups finish. The gateway serves the maintenance screen
independently of the app container. A frontend that goes down unexpectedly gets
the branded unavailable page. The existing localhost and Tailscale URLs still apply.

An existing installation needs the additive migration and the new gateway and
observer services. Do the initial port cutover when no visit or payment is active.

~~~powershell
docker compose exec backend python manage.py migrate
docker compose --profile frontend up -d --no-deps operations-observer frontend-gateway kiosk hub advisor admin
~~~

Start the frontend again after the update and select **Restore access**. For Admin,
run the local command from this workspace. It checks that the app and its entry
script are responding before reopening it. Activity records the change.

~~~powershell
docker compose exec backend python manage.py restore_frontend admin
~~~

The [Windows monitoring task](infrastructure/host-agent/README.md) collects real
Docker state at sign-in. The Compose observer independently samples Terminal
connections. Gaps in either history indicate missing observations.

After a maintenance change commits, Redis notifies the gateway to refresh its
saved modes. The gateway also refreshes at startup, after Redis reconnects, and
once per minute. The gateway image installs its pinned Redis client during build.

## Flexible collection pilot

In Admin, open **Orders & payments → Collection policy → Edit policy**.
Turn on **Flexible collection**, choose the stock hold and collection window,
then select **Save policy**. The starting durations are 72 hours and 60 days.
Admin saves the rule for newly paid customer orders. Existing orders keep their
recorded deadlines. Keep the order worker running for stock release, reminder
emails and deadline refunds. The pilot uses the existing simulated dispenser.

Customers can request a stock-hold reset from the gear on a paid flexible
order in Hub. Review requests from **Admin → Overview → Reservation requests**.
Approval starts a new hold for the approved packs, capped at the recorded pickup
deadline, and queues an email. If the hold ended, Admin can re-reserve the packs
still available at the original kiosk. Refusal closes requests for that order.

`GUEST_PRINT_ONLY_CHECKOUT` controls paper-only guest checkout. Kashier accepted
creation of an email-free sandbox session. Leave the switch off until sandbox
payment completion and the resulting receipt have been confirmed end to end.
