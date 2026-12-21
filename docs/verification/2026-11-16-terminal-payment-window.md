# Terminal payment window — 16 November 2026

Implemented embedded Kashier checkout for basket, prescription and resume paths.
The warning preserves its iframe, asks at 60 seconds, and expires unanswered after
20 seconds. Guests repeatedly extend by three minutes. Customers verify the
existing PIN to repeatedly extend by five minutes. All windows end at the original
provider/reservation deadline. The backend defers dispensing during warning/PIN
entry and creates idempotent guest refund work after an expired bound session
when payment succeeded and dispensing never started.

Verification completed
- Existing payment suite, 42 tests passed.
- Expanded purchase API plus cart compatibility, 47 tests passed.
- Session controller and device proxy, 24 tests passed.
- Checkout browser regressions, 19 tests passed, including English and Arabic.
- Dedicated guest and customer repeated-extension browser checks, both passed.
- Production Terminal build and typecheck passed. Existing 500 kB bundle advisory.
- API schema validated and shared types generated.
- Inspected warning and PIN overlays at 1024 × 600.

Remaining acceptance
- Real Kashier iframe display was verified in the earlier unpaid sandbox probe.
- A user-operated full Kashier sandbox payment and bank/3DS challenge remain
  unverified for the completed overlay. Browser payment tests intercept the
  provider and exercise controlled outcomes.
- Physical dispensing and real refund settlement remain outside these checks.
