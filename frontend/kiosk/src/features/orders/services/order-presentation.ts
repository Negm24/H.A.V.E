import type { PurchaseOrder } from '@have/shared/api/purchase'

export function requiresCollection(order: { collection_required?: boolean; channel?: string }): boolean {
  // Older, already-issued order responses may predate the explicit field.
  return order.collection_required ?? order.channel === 'HUB'
}

export function isUnfinishedCheckout(order: Pick<PurchaseOrder, 'paid_at' | 'status' | 'payment_state'>): boolean {
  return !order.paid_at && ['PENDING', 'REVIEW_REQUIRED'].includes(order.status)
    && (!order.payment_state || ['AWAITING_PAYMENT', 'CHECKING_PAYMENT'].includes(order.payment_state))
}

export type StatusOrder = Pick<PurchaseOrder, 'paid_at' | 'status' | 'payment_state' | 'collection_deadline' | 'cancellation_reason' | 'refund_status'> & {
  collection_required?: boolean
  channel?: string
}

export function awaitingCollection(order: StatusOrder): boolean {
  return order.status === 'PENDING' && !!order.paid_at && requiresCollection(order) && !!order.collection_deadline
}

export function orderStatusKey(order: StatusOrder, now = Date.now()): string {
  if (order.cancellation_reason === 'COLLECTION_EXPIRED' || awaitingCollection(order) && Date.parse(order.collection_deadline!) <= now) return 'expired'
  if (order.status === 'COMPLETED') return 'statuses.COMPLETED'
  if (order.payment_state === 'CHECKING_PAYMENT') return 'checkingPayment'
  if (order.status === 'CANCELLED' && order.refund_status) {
    if (order.refund_status === 'SUCCEEDED') return 'refunded'
    return order.refund_status === 'FAILED' ? 'refundReview' : 'refundPending'
  }
  if (order.payment_state === 'EXPIRED') return 'paymentExpired'
  if (order.status === 'CANCELLED') return 'statuses.CANCELLED'
  if (order.payment_state === 'FAILED') return 'paymentFailed'
  if (awaitingCollection(order)) return 'awaitingCollection'
  if (isUnfinishedCheckout(order) && order.status === 'PENDING') return 'awaitingPayment'
  if (order.status === 'PENDING' && !!order.paid_at) return 'paid'
  return `statuses.${order.status}`
}

export function checkoutSecondsRemaining(order: PurchaseOrder, now = Date.now()): number {
  const deadline = Date.parse(order.expires_at ?? '')
  return Number.isFinite(deadline) ? Math.max(0, Math.ceil((deadline - now) / 1_000)) : 0
}

export function canResumeCheckout(order: PurchaseOrder, now = Date.now()): boolean {
  return isUnfinishedCheckout(order) && order.can_resume === true && checkoutSecondsRemaining(order, now) > 0
}
