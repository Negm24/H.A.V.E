import { BrandLoading, PageLoadFailure, RefreshFailure, useMaintenanceRedirect } from '@have/shared/brand'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { hubPurchaseApi, isHostedCheckoutUrl, type HubOrderSummary, type HubOrderHistoryView } from '@have/shared/api/purchase'
import { ApiError } from '@have/shared/api'
import { useScreenReady } from '@have/shared/telemetry/react'
import { useTranslation } from '@have/shared/i18n'
import { Alert, Button } from '@have/shared/ui/controls'
import { CatalogueModal } from '@have/shared/ui/catalogue'
import { useSession } from '../../../app/providers'
import { useHubCatalogue } from '../../catalogue/hooks/use-catalogue'
import { useCollectionSummary } from '../hooks/use-collection-summary'
import { useOrderHistory } from '../hooks/use-order-history'
import { useOrderClock } from '../hooks/use-order-clock'
import { canResumeCheckout, orderStatusLabel, unfinishedCheckout } from '../services/payment-status'
import { CheckoutDeadline } from '../components/CheckoutDeadline'
import { HistoryPagination } from '../../../components/HistoryPagination'
import '../styles/orders.css'

export function OrderHistoryPage() {
  const [params] = useSearchParams()
  const filter = params.get('view')
  const view = filter === 'ready' || filter === 'unpaid' ? filter : 'all'
  return <OrderHistory key={view} view={view} />
}

function OrderHistory({ view }: { view: HubOrderHistoryView }) {
  const { t, i18n } = useTranslation('hubPurchase'), { session, customer } = useSession(), navigate = useNavigate(), catalogue = useHubCatalogue()
  const [page, setPage] = useState(1)
  const { refresh: refreshSummary } = useCollectionSummary(), { orders, next, loading, failed, refresh, closed, hasSnapshot } = useOrderHistory(view, page)
  useMaintenanceRedirect('hub', closed)
  useScreenReady(!loading && !failed, 'order_history')
  const [cancel, setCancel] = useState<HubOrderSummary | null>(null), [busy, setBusy] = useState<string | null>(null), [error, setError] = useState('')
  const active = useRef<AbortController | null>(null), pending = orders.filter(unfinishedCheckout), history = orders.filter(order => !unfinishedCheckout(order))
  const now = useOrderClock(pending.length > 0 || history.some(order => order.status === 'PENDING' && !!order.collection_reserved_until))
  useEffect(() => () => active.current?.abort(), [customer?.id])
  const resume = async (order: HubOrderSummary) => {
    if (busy || !canResumeCheckout(order, Date.now())) return
    const controller = new AbortController(); active.current = controller; setBusy(order.id); setError('')
    try {
      const result = await session.authorized(token => hubPurchaseApi.resume(token, order.id, controller.signal))
      if (controller.signal.aborted) return
      if (!result.checkout_url) { navigate(`/orders/${result.order.id}`); return }
      if (!isHostedCheckoutUrl(result.checkout_url)) { setError('unsafeCheckout'); return }
      window.location.assign(result.checkout_url)
    } catch (failure) {
      if (!controller.signal.aborted) { setError(failure instanceof ApiError && failure.status === 409 ? 'resumeConflict' : 'resumeUnconfirmed'); await refresh() }
    } finally { if (!controller.signal.aborted) { setBusy(null); void refreshSummary() } }
  }
  const cancelCheckout = async () => {
    if (!cancel || busy) return
    const controller = new AbortController(); active.current = controller; setBusy(cancel.id); setError('')
    try {
      await session.authorized(token => hubPurchaseApi.cancel(token, cancel.id, controller.signal))
      if (!controller.signal.aborted) { setCancel(null); await Promise.all([refresh(), refreshSummary(), catalogue.refresh()]) }
    } catch (failure) {
      if (!controller.signal.aborted) { setError(failure instanceof ApiError && failure.code === 'PAYMENT_CHECKING' ? 'checkingPaymentHelp' : failure instanceof ApiError && failure.status === 409 ? 'actionConflict' : 'actionUnconfirmed'); await refresh() }
    } finally { if (!controller.signal.aborted) setBusy(null) }
  }
  const card = (order: HubOrderSummary, unfinished = false) => <article className="hub-order-card" key={order.id}>
    <div><Link className="hub-order-card-link" to={`/orders/${order.id}`} state={{ orderHistoryView: view }}><strong dir="ltr">{order.order_number}</strong></Link><span>{new Date(order.created_at).toLocaleDateString(i18n.language)}</span></div><span className={`hub-order-status status-${order.status.toLowerCase()}`}>{t(orderStatusLabel(order))}</span><p>{order.terminal.display_name}</p><div><span>{order.collection_reserved_until && order.status === 'PENDING' && order.remaining_pack_count != null
      ? t('packsLeftToCollect', { count: order.remaining_pack_count }) : t('items', { count: order.pack_count })}</span><b>{order.customer_payable_amount} {order.currency}</b></div>
    {order.status === 'PENDING' && order.collection_reserved_until && order.collection_deadline &&
      <p className="hub-muted">{(Date.parse(order.collection_reserved_until) > now || Date.parse(order.collection_deadline) > now)
        ? t(Date.parse(order.collection_reserved_until) > now ? 'reservedUntilDate' : 'collectByDate', {
          date: new Date(Date.parse(order.collection_reserved_until) > now ? order.collection_reserved_until : order.collection_deadline)
            .toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }),
        }) : t('collectionWindowEnded')}</p>}
    {unfinished && <><CheckoutDeadline expiresAt={order.expires_at} now={now} /><p className="hub-muted">{t('checkoutSnapshot')}</p><div className="hub-order-actions">{canResumeCheckout(order, now) && <Button variant="primary" disabled={!!busy || failed} onClick={() => void resume(order)}>{busy === order.id ? t('working') : t('continuePayment')}</Button>}<Button disabled={!!busy || failed} onClick={() => { setError(''); setCancel(order) }}>{t('cancelCheckout')}</Button><Link to={`/orders/${order.id}`} state={{ orderHistoryView: view }}>{t('viewDetails')}</Link></div></>}
  </article>
  if (closed) return <BrandLoading>{t('loading')}</BrandLoading>
  if (failed && !hasSnapshot && page === 1) return <PageLoadFailure app="hub" />
  const title = t(view === 'all' ? 'history' : view === 'ready' ? 'readyOrders' : 'unpaidOrders')
  return <section className="hub-orders"><Link to={view === 'all' ? '/profile' : '/dashboard'}>← {t(view === 'all' ? 'profile' : 'home')}</Link><h1>{title}</h1>
    <RefreshFailure area="orders" failed={failed && hasSnapshot} pending={loading} retry={() => void refresh()} />
    {failed && !hasSnapshot && <Alert>{t('unavailable')} <Button onClick={() => void refresh()}>{t('refresh')}</Button></Alert>}
    {error && !cancel && <Alert>{t(error)}</Alert>}
    {loading && !hasSnapshot ? <BrandLoading>{t('loading')}</BrandLoading> : !orders.length ? !failed && <p>{t('emptyOrders')}</p> : <>
      {!!pending.length && <section aria-labelledby="hub-unfinished-title"><h2 id="hub-unfinished-title">{t('unfinishedCheckouts')}</h2><div className="hub-order-list">{pending.map(order => card(order, true))}</div></section>}
      {!!history.length && <section aria-label={t('purchases')}>{view === 'all' && <h2>{t('purchases')}</h2>}<div className="hub-order-list">{history.map(order => card(order))}</div></section>}
    </>}
    <HistoryPagination page={page} next={next} pending={loading || !!busy} onPage={setPage} label={title} />
    {cancel && <CatalogueModal title={t('cancelCheckout')} close={busy ? undefined : () => setCancel(null)}><p>{t('cancelCheckoutConfirm')}</p>{error && <Alert>{t(error)}</Alert>}<div className="hub-order-actions"><Button disabled={!!busy} onClick={() => setCancel(null)}>{t('keep')}</Button><Button variant="primary" pending={!!busy} onClick={() => void cancelCheckout()}>{t('confirm')}</Button></div></CatalogueModal>}
  </section>
}
