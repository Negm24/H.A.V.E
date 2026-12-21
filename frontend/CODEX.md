# H.A.V.E frontend implementation index

Bug-fix checkpoint — 2026-10-17: Successful Terminal PIN/QR login discards guest
items and starts empty, without changing the original session maximum. This
supersedes earlier basket-preservation notes; independent Hub carts remain intact.
No public-to-local payment-return bridge is included. The later free HTTPS tunnel
testing setup is documented in README.md; this is not a hosted deployment.

Read the [decision intake](../DECISION-INTAKE.md) for approved increment scope.
The old root `kiosk/` is a read-only design reference for this work, not the new build target.

Update — 2026-10-15: Terminal and Hub now also implement catalogue/cart discovery.
Read the kiosk and Hub requirements before modifying those features.
One account-owned Redis basket is shared across them; paid orders/collection remain
future requirements. The original authentication-only scope above is historical.

Update — 2026-10-17: Kashier sandbox purchasing and Order History are implemented. Hub chooses its collection Terminal BEFORE browsing. Hub baskets are separate per customer/machine; Terminal baskets are session-only. The old cross-app cart chooser is removed. Read the latest dated Increment 2/3 sections and backend/AUTH_GUIDE.md before editing purchase flows. Saved cards are added during Hub hosted purchases; no raw card form is allowed in H.A.V.E.

Update — 2026-10-18: stable HTTPS testing uses Windows Tailscale Funnel, Hub on 443
and Kiosk on 8443, with private development/access.local.json. Cloudflare Quick
Tunnel configuration is retired. See README.md for setup and outstanding manual
phone/payment acceptance; no authentication or purchase policy changes.
