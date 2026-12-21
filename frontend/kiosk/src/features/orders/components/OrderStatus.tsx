import { SadMark, SuccessMark } from '@have/shared/brand'
import { useTranslation } from '@have/shared/i18n'
import { orderStatusKey, type StatusOrder } from '../services/order-presentation'

export function OrderStatus({ order, now, animated = false }: { order: StatusOrder; now?: number; animated?: boolean }) {
  const { t } = useTranslation('orders')
  const key = orderStatusKey(order, now)
  const success = key === 'statuses.COMPLETED' || key === 'paid' || key === 'refunded'
  const closed = key === 'expired' || key === 'paymentExpired' || key === 'paymentFailed' || key === 'statuses.CANCELLED'
  if (key === 'awaitingCollection') return <span className="order-status order-status-awaiting-collection">
    <span>{t('paid')}</span><span>{t(key)}</span>
  </span>
  const tone = success ? 'completed'
    : closed || key === 'refundReview' || key === 'statuses.REVIEW_REQUIRED' ? 'cancelled'
    : key === 'refundPending' || key === 'checkingPayment' || key === 'awaitingPayment' ? 'attention'
    : 'active'
  return <span className={`order-status order-status-${tone}`}>{t(key)}
    {animated && (closed ? <SadMark size={30} title="" /> : success && <SuccessMark size={30} title="" />)}
  </span>
}
