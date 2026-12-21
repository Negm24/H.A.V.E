import { SadMark, SuccessMark } from '@have/shared/brand'
import { useTranslation } from '@have/shared/i18n'
import { ClockIcon } from '@have/shared/ui/icons'
import type { PurchaseOrder } from '@have/shared/api/purchase'
import { orderStatusLabel, unfinishedCheckout } from '../services/payment-status'
import { CheckoutDeadline } from './CheckoutDeadline'
import { CollectionSettings } from './CollectionSettings'

export function OrderHeading({ order, now, collectionDeadline }: { order: PurchaseOrder; now: number; collectionDeadline: number }) {
  const { t, i18n } = useTranslation('hubPurchase')
  const status = orderStatusLabel(order)
  const awaitingCollection = status === 'awaitingCollection'
  const minutesLeft = Math.ceil((collectionDeadline - now) / 60_000)
  const collectionEnded = minutesLeft <= 0
  const closed = order.status === 'CANCELLED' || order.payment_state === 'FAILED' ||
    order.payment_state === 'EXPIRED' || (awaitingCollection && collectionEnded)
  const success = !closed && (awaitingCollection || order.status === 'COMPLETED')
  const paidAt = Date.parse(order.paid_at ?? '')
  const reservedUntil = Date.parse(order.collection_reserved_until ?? '')
  const hasSettings = awaitingCollection && minutesLeft > 0 && Number.isFinite(paidAt) && Number.isFinite(reservedUntil)
  const stamp = (value: string) => new Date(value).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })

  return <>
    <header className={`hub-order-heading${hasSettings ? ' hub-order-heading-with-settings' : ''}`}>
      <div className="hub-order-identity">
        {success && <span className="hub-order-success"><SuccessMark size={64} title="" /></span>}
        {closed && <span className="hub-order-success hub-order-closed"><SadMark size={64} title="" /></span>}
        <div>
          <h1 aria-label={awaitingCollection && !collectionEnded ? t('awaitingCollection') : undefined}>
            {awaitingCollection && !collectionEnded ? <span className="hub-order-paid-badge">
              <span>{t('paidAmount')}</span><span>{t('awaitingCollectionStatus')}</span>
            </span> : t(awaitingCollection && collectionEnded ? 'collectionWindowEnded' : status)}
          </h1>
          <p>{t('order')} <bdi dir="ltr">{order.order_number}</bdi></p>
        </div>
      </div>
      {minutesLeft > 0 && !order.collection_reserved_until && <div className="hub-order-countdown" aria-live="off">
        <ClockIcon width={21} height={21} />
        <div>
          <span>{t('collectionTimeLeft')}</span>
          <strong>{t('collectionDuration', { hours: Math.floor(minutesLeft / 60), minutes: minutesLeft % 60 })}</strong>
        </div>
      </div>}
      {minutesLeft > 0 && order.collection_reserved_until && order.collection_deadline &&
        <div className="hub-order-countdown">
          <ClockIcon width={21} height={21} />
          <div>{reservedUntil > now && order.reserved_pack_count !== 0 && <p>{t(
            order.reserved_pack_count === undefined ? 'reservedUntilAt' : 'reservedPacksUntilAt', {
              count: order.reserved_pack_count, kiosk: order.terminal.display_name, date: stamp(order.collection_reserved_until),
            })}</p>}<strong>{t('collectByDate', { date: stamp(order.collection_deadline) })}</strong></div>
        </div>}
      {hasSettings && <CollectionSettings key={order.id} orderId={order.id} kiosk={order.terminal.display_name}
        heldPacks={order.reserved_pack_count}
        paidAt={paidAt} reservedUntil={reservedUntil} deadline={collectionDeadline} now={now} />}
    </header>
    {unfinishedCheckout(order) && <CheckoutDeadline expiresAt={order.expires_at} now={now} />}
  </>
}
