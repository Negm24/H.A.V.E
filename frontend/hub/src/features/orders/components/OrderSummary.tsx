import { useTranslation } from '@have/shared/i18n'
import type { PurchaseOrder } from '@have/shared/api/purchase'
import { ExternalLinkIcon } from '@have/shared/ui/icons'
import { KioskMapPreview, kioskMapsUrl } from '../../prescriptions/components/KioskMapPreview'

export function OrderSummary({ order }: { order: PurchaseOrder }) {
  const { t, i18n } = useTranslation('hubPurchase')
  const { terminal, currency } = order
  const arabic = i18n.language === 'ar'
  const address = arabic ? terminal.address_ar || terminal.address_en : terminal.address_en || terminal.address_ar
  const fullyPaid = !!order.paid_at && Number(order.total_paid) === Number(order.customer_payable_amount)
  const refundMessage = order.refund_status === 'SUCCEEDED'
    ? order.collection_reserved_until ? 'collectionRefundConfirmed' : 'refundConfirmed'
    : order.refund_status === 'FAILED' ? 'refundFailed'
    : order.refund_status ? order.collection_reserved_until ? 'collectionRefundProcessing' : 'refundProcessing' : null

  return <>
    <section className="hub-order-location" aria-labelledby="hub-order-location-heading">
      <KioskMapPreview location={terminal} />
      <div className="hub-order-location-body">
        <h2 id="hub-order-location-heading">{t(order.collection_reserved_until ? 'originalCollectionLocation' : 'collectionLocation')}</h2>
        <strong><bdi>{terminal.display_name}</bdi></strong>
        <p><bdi>{address}</bdi></p>
        <a href={kioskMapsUrl(terminal)} target="_blank" rel="noopener noreferrer">
          {t('openGoogleMaps')} <ExternalLinkIcon width={16} height={16} />
        </a>
      </div>
    </section>
    <section className="hub-order-purchase" aria-labelledby="hub-order-purchase-heading">
      <h2 id="hub-order-purchase-heading">{t('purchaseSummary')}</h2>
      <ul className="hub-order-lines">
        {order.items.map(item => <li className="hub-order-line" key={item.id}>
          <div>
            <strong dir="auto">{arabic ? item.name_ar : item.name_en}</strong>
            <div className="hub-order-line-description">
              {item.pack_description && <bdi>{item.pack_description}</bdi>}
              <bdi dir="ltr">{item.quantity_requested} × {item.unit_price} {currency}</bdi>
            </div>
          </div>
          <div>
            <bdi dir="ltr"><b>{item.line_total} {currency}</b></bdi>
            {(item.quantity_dispensed > 0 || order.status === 'COMPLETED' || order.status === 'REVIEW_REQUIRED') &&
              <small>{t('dispensed', { count: item.quantity_dispensed })}</small>}
            {!!item.quantity_refunded && <small>{t('refundedPacks', { count: item.quantity_refunded })}</small>}
          </div>
        </li>)}
      </ul>
      <dl className="hub-order-totals">
        <div className="hub-order-total">
          <dt>{t(fullyPaid ? 'totalPaid' : 'total')}</dt>
          <dd><bdi dir="ltr">{order.customer_payable_amount} {currency}</bdi></dd>
        </div>
        {!fullyPaid && Number(order.total_paid) > 0 && <div>
          <dt>{t('paidAmount')}</dt><dd><bdi dir="ltr">{order.total_paid} {currency}</bdi></dd>
        </div>}
        {Number(order.total_refunded) > 0 && <div>
          <dt>{t('refunded')}</dt><dd><bdi dir="ltr">{order.total_refunded} {currency}</bdi></dd>
        </div>}
        {order.status === 'CANCELLED' && !Number(order.total_refunded) && Number(order.uncollected_amount) > 0 &&
          <div><dt>{t('uncollectedValue')}</dt><dd><bdi dir="ltr">{order.uncollected_amount} {currency}</bdi></dd></div>}
      </dl>
      {order.email_receipt_to && <p className="hub-order-email">
        <span>{t(order.receipt?.email_sent_at ? 'emailSent' : 'receiptEmail')}</span>
        <bdi dir="ltr">{order.email_receipt_to}</bdi>
      </p>}
      {refundMessage && <p className="hub-order-refund" role="status">{t(refundMessage)}</p>}
      {!!order.pickup_locations?.length && <details className="hub-order-pickup-history">
        <summary>{t('pickupHistory')}</summary>
        <ul>{order.pickup_locations.map(pickup => <li key={pickup.id}>
          <bdi>{pickup.terminal_name}</bdi> · {t('items', { count: pickup.pack_count })} · <time dateTime={pickup.confirmed_at}>
            {new Date(pickup.confirmed_at).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })}
          </time>
        </li>)}</ul>
      </details>}
    </section>
  </>
}
