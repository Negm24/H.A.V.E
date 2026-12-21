# Guest checkout investigation


## Guest payment-start rejection — 15 November 2026

Kashier TEST rejected guest session creation with HTTP 400 because
customer.reference was required. Failed order HAVE-20261115-F182EF9CB15C had
PAYMENT_FAILED, no paid timestamp, no provider session ID and one failed capture
attempt. Retrying returned that cancelled order; it did not create another payment.

Guest session payloads now include HAVE:GUEST:{order_number}, scoped to the
individual purchase. Saving cards remains absent and retrieval remains false.
A fictional sandbox diagnostic reproduced the field rejection before this change;
the corrected payload was accepted and its unpaid session was closed immediately.

The shared checkout view now returns the known cancelled order on the first
definitive provider rejection. Terminal shows an English/Arabic explanation that
payment did not start and the basket is retained, with an explicit return to basket.
Unknown outcomes retain the existing same-attempt verification/retry behavior.

42 isolated backend payment tests passed, including first-response cancellation,
idempotent retry and preserved basket. Terminal browser purchase regressions and
production build are checked separately.

Terminal typecheck/build passed. All 18 affected browser cases passed across the
regression run and corrected rejection-fixture rerun. The sandbox check validated
session creation and closure only; no checkout payment was submitted.
