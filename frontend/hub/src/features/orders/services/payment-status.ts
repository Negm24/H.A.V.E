import type { PurchaseOrder } from '@have/shared/api/purchase'

type PaymentStateOrder = Pick<PurchaseOrder, 'payment_state' | 'paid_at' | 'status'>
type CollectionOrder = { collection_required?: boolean; channel?: string }

export function orderPaymentState(order: PaymentStateOrder) {
  if (order.payment_state) return order.payment_state
  // Older checkout returns remain readable while clients/schema roll forward.
  if (order.paid_at) return 'PAID'
  if (order.status === 'REVIEW_REQUIRED') return 'CHECKING_PAYMENT'
  if (order.status === 'CANCELLED') return 'EXPIRED'
  return 'AWAITING_PAYMENT'
}

export function unfinishedCheckout(order: Pick<PaymentStateOrder, 'paid_at' | 'status'>) {
  return !order.paid_at && ['PENDING', 'REVIEW_REQUIRED'].includes(order.status)
}

export function checkoutSecondsRemaining(expiresAt: string | null, now: number) {
  if (!expiresAt) return 0
  const expires = Date.parse(expiresAt)
  return Number.isFinite(expires) ? Math.max(0, Math.ceil((expires - now) / 1_000)) : 0
}

export function canResumeCheckout(order: PaymentStateOrder & Pick<PurchaseOrder, 'can_resume' | 'expires_at'>, now: number) {
  return order.can_resume === true && unfinishedCheckout(order) && orderPaymentState(order) === 'AWAITING_PAYMENT' && checkoutSecondsRemaining(order.expires_at, now) > 0
}

export function requiresCollection(order: CollectionOrder) {
  return order.collection_required ?? order.channel === 'HUB'
}

export function orderStatusLabel(order: PaymentStateOrder & CollectionOrder & Pick<PurchaseOrder, 'cancellation_reason' | 'collection_reserved_until'>) {
  if (unfinishedCheckout(order)) return `paymentStates.${orderPaymentState(order)}`
  if (order.status === 'PENDING' && order.paid_at && requiresCollection(order)) return 'awaitingCollection'
  return order.cancellation_reason === 'COLLECTION_EXPIRED' || order.cancellation_reason === 'PRESCRIPTION_INVALID'
    && order.collection_reserved_until ? order.collection_reserved_until ? 'collectionClosed' : 'expired' : `statuses.${order.status}`
}
