import { BrandLoading, PageLoadFailure, RefreshFailure, useMaintenanceRedirect } from '@have/shared/brand'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { hubPurchaseApi, isHostedCheckoutUrl } from '@have/shared/api/purchase'
import { ApiError } from '@have/shared/api'
import { useTranslation } from '@have/shared/i18n'
import { Alert, Button } from '@have/shared/ui/controls'
import { CatalogueModal } from '@have/shared/ui/catalogue'
import { useSession } from '../../../app/providers'
import { useHubCatalogue } from '../../catalogue/hooks/use-catalogue'
import { useOrder } from '../hooks/use-order'
import { OrderSummary } from '../components/OrderSummary'
import { OrderHeading } from '../components/OrderHeading'
import { PickupCode } from '../components/PickupCode'
import { useCollectionSummary } from '../hooks/use-collection-summary'
import { useOrderClock } from '../hooks/use-order-clock'
import { canResumeCheckout, requiresCollection, unfinishedCheckout } from '../services/payment-status'
import '../styles/orders.css'

export function OrderDetailPage() {
  const { orderId = '' } = useParams(), { t } = useTranslation('hubPurchase'), location = useLocation(), navigate = useNavigate()
  const draining = useOutletContext() === 'draining'
  const { order, loading, problem, setOrder, refresh, closed } = useOrder(orderId, draining), { session, customer } = useSession(), catalogue = useHubCatalogue()
  useMaintenanceRedirect('hub', closed)
  const { refresh: refreshSummary } = useCollectionSummary()
  const collectionDeadline = order?.paid_at && order.status === 'PENDING' && requiresCollection(order)
    ? Date.parse(order.collection_deadline ?? '') : NaN
  const hasCollectionDeadline = Number.isFinite(collectionDeadline)
  const now = useOrderClock(!!order && (unfinishedCheckout(order) || hasCollectionDeadline))
  const collectionEnded = hasCollectionDeadline && collectionDeadline <= now
  const expiryRefresh = useRef('')
  useEffect(() => {
    if (!collectionEnded) return
    const expiry = `${customer?.id}/${orderId}/${collectionDeadline}`
    if (expiryRefresh.current === expiry) return
    expiryRefresh.current = expiry
    refresh()
  }, [collectionEnded, collectionDeadline, customer?.id, orderId, refresh])
  const [action, setAction] = useState<'cancel' | 'reorder' | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [orderId, customer?.id])
  useEffect(() => { if (order) { void refreshSummary(); void catalogue.refresh() } }, [order?.paid_at, order?.status])
  useEffect(() => {
    if (order && !catalogue.terminal && new URLSearchParams(location.search).get('payment') === 'return') catalogue.selectTerminal(order.terminal)
  }, [order?.terminal.serial_number, catalogue.terminal?.serial_number, location.search])
  const act = async () => {
    if (!order || busy || !action) return
    const controller = new AbortController(); active.current = controller; setBusy(true); setError('')
    try {
      if (action === 'cancel') {
        const result = await session.authorized(token => hubPurchaseApi.cancel(token, order.id, controller.signal))
        if (!controller.signal.aborted) { setOrder(result); setAction(null); await Promise.all([catalogue.refresh(), refreshSummary()]) }
      } else {
        if (!catalogue.cart || catalogue.cartError) { setError('cartUnavailable'); return }
        await session.authorized(token => hubPurchaseApi.reorder(token, order.id, catalogue.cart!.version, true, controller.signal))
        if (!controller.signal.aborted) { await catalogue.refresh(); setAction(null); navigate('/browse/categories'); catalogue.openCart() }
      }
    } catch (failure) {
      if (controller.signal.aborted) return
      setError(failure instanceof ApiError && failure.code === 'PAYMENT_CHECKING' ? 'checkingPaymentHelp' : failure instanceof ApiError && failure.status === 409 ? 'actionConflict' : 'actionUnconfirmed')
      refresh(); await catalogue.refresh()
    } finally { if (!controller.signal.aborted) setBusy(false) }
  }
  const reorder = () => {
    if (!order) return
    catalogue.selectTerminal(order.terminal)
    setError(''); setAction('reorder')
  }
  const resume = async () => {
    if (!order || busy || !canResumeCheckout(order, Date.now())) return
    const controller = new AbortController(); active.current = controller; setBusy(true); setError('')
    try {
      const result = await session.authorized(token => hubPurchaseApi.resume(token, order.id, controller.signal))
      if (controller.signal.aborted) return
      setOrder(result.order)
      if (!result.checkout_url) { await refreshSummary(); await catalogue.refresh(); return }
      if (!isHostedCheckoutUrl(result.checkout_url)) { setError('unsafeCheckout'); return }
      window.location.assign(result.checkout_url)
    } catch (failure) {
      if (!controller.signal.aborted) { setError(failure instanceof ApiError && failure.status === 409 ? 'resumeConflict' : 'resumeUnconfirmed'); refresh() }
    } finally { if (!controller.signal.aborted) setBusy(false) }
  }
  if (closed) return <BrandLoading>{t('loading')}</BrandLoading>
  if (!order && problem) return <PageLoadFailure app="hub" kind={problem} />
  const readError = !!problem
  const historyView = location.state?.orderHistoryView
  const fromDashboard = location.state?.fromDashboard === true && !draining
  const history = historyView === 'ready' || historyView === 'unpaid' ? `/orders?view=${historyView}` : '/orders'
  return <section className="hub-order-detail"><Link to={fromDashboard ? '/dashboard' : history}>← {t(fromDashboard ? 'home' : 'history')}</Link>
    {location.state?.notice === 'unsafeCheckout' && <Alert>{t('unsafeCheckout')}</Alert>}
    {order && <RefreshFailure area="order" failed={readError} pending={loading} retry={refresh} />}
    {loading && !order ? <BrandLoading>{t('loading')}</BrandLoading> : order && <>
      <OrderHeading order={order} now={now} collectionDeadline={collectionDeadline} />
      {hasCollectionDeadline && !collectionEnded && !draining && <PickupCode key={order.id} order={order} now={now} collectionDeadline={collectionDeadline} />}
      {order.status === 'PENDING' && (!order.paid_at || !requiresCollection(order)) &&
        <p className="hub-order-note">{t(order.paid_at ? 'paymentConfirmed' : 'paymentPending')}</p>}
      {unfinishedCheckout(order) && <p className="hub-muted">{t('checkoutSnapshot')} {t('resumeInfo')}</p>}
      {!!order.paid_at && order.cart_preserved && <p role="status" className="hub-order-note">{t('cartAfterPayment')}</p>}
      {order.status === 'REVIEW_REQUIRED' && <Alert>{t('reviewRequired')}</Alert>}
      <OrderSummary order={order} />
      {error && !action && <Alert>{t(error)}</Alert>}
      <div className="hub-order-actions">{canResumeCheckout(order, now) && <Button variant="primary" pending={busy && !action} disabled={busy || loading || !!readError} onClick={() => void resume()}>{t('continuePayment')}</Button>}{['PENDING', 'REVIEW_REQUIRED'].includes(order.status) && <Button disabled={busy || loading || !!readError} onClick={() => { setError(''); setAction('cancel') }}>{t(unfinishedCheckout(order) ? 'cancelCheckout' : 'cancelOrder')}</Button>}{['COMPLETED', 'CANCELLED'].includes(order.status) && <Button variant="primary" disabled={busy} onClick={reorder}>{t('reorder')}</Button>}<Button disabled={busy} pending={loading} onClick={refresh}>{t('refresh')}</Button></div>
    </>}
    {action && order && <CatalogueModal title={t(action === 'cancel' ? 'cancelOrder' : 'reorder')} close={busy ? undefined : () => setAction(null)}>
      <p>{t(action === 'cancel' ? unfinishedCheckout(order) ? 'cancelCheckoutConfirm' : order.collection_reserved_until ? 'cancelRemaining' : 'cancelConfirm' : catalogue.cart?.items.length ? 'replaceCartConfirm' : 'reorderConfirm')}</p>
      {action === 'reorder' && <p>{t('collectionTerminal')}: <strong>{order.terminal.display_name}</strong></p>}
      {error && <Alert>{t(error)}</Alert>}
      <div className="hub-order-actions"><Button disabled={busy} onClick={() => setAction(null)}>{t('keep')}</Button><Button variant="primary" pending={busy} disabled={action === 'reorder' && (!catalogue.cart || catalogue.cartError || catalogue.loading)} onClick={() => void act()}>{t('confirm')}</Button></div>
    </CatalogueModal>}
  </section>
}
