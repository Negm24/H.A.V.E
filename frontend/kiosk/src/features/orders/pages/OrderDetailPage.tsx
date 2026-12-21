import { BrandLoading, PageLoadFailure, RefreshFailure } from '@have/shared/brand'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from '@have/shared/i18n'
import { terminalPurchaseApi, type CollectionQuote, type PurchaseOrder } from '@have/shared/api/purchase'
import { Alert, Button } from '@have/shared/ui/controls'
import { CatalogueModal } from '@have/shared/ui/catalogue'
import { KioskFrame } from '../../../layouts/KioskFrame'
import { useSession } from '../../session/hooks/use-session'
import { useCatalogue } from '../../catalogue/hooks/use-catalogue'
import { OrderSummary } from '../components/OrderSummary'
import { useOrderOperation } from '../hooks/use-order-operation'
import { useCollectionSummary } from '../hooks/use-collection-summary'
import { CheckoutRecovery } from '../components/CheckoutRecovery'
import { CollectionPacks } from '../components/CollectionPacks'
import { awaitingCollection, isUnfinishedCheckout } from '../services/order-presentation'
import '../styles/orders.css'

export function OrderDetailPage() {
  const { orderId = '' } = useParams(), navigate = useNavigate(), { t, i18n } = useTranslation('orders')
  const { state: origin } = useLocation()
  const view = origin?.orderHistoryView
  const filtered = view === 'ready' || view === 'unpaid' || view === 'elsewhere'
  const back = origin?.fromDashboard ? '/dashboard' : filtered ? '/profile/orders?view=' + view : '/profile/orders'
  const { controller, state } = useSession(), { cart, refresh, busy: cartBusy } = useCatalogue()
  const { refresh: refreshSummary } = useCollectionSummary()
  const [order, setOrder] = useState<PurchaseOrder | null>(null), [confirm, setConfirm] = useState<'cancel' | 'reorder' | 'collect' | null>(null)
  const { run, busy, error } = useOrderOperation(orderId)
  const { run: runRead, error: readError } = useOrderOperation(orderId)
  const [reading, setReading] = useState(false)
  const [quote, setQuote] = useState<CollectionQuote | null>(null)
  const flight = useRef<{ orderId: string; promise: Promise<void> } | null>(null)
  const warning = state.remaining <= 30
  const load = useCallback(async (background = false) => {
    if (!background) setReading(true)
    if (flight.current?.orderId !== orderId) {
      const promise = runRead(() => controller.request((token, signal) =>
        terminalPurchaseApi.detail(token, orderId, signal, background)), false).then(result => {
        if (result) setOrder(result)
      })
      flight.current = { orderId, promise }
    }
    const current = flight.current
    await current.promise
    if (flight.current === current) {
      flight.current = null
      setReading(false)
    }
  }, [controller, orderId, runRead])
  useEffect(() => {
    setOrder(null)
    void load()
    return () => { flight.current = null }
  }, [load])
  useEffect(() => { if (warning) setConfirm(null) }, [warning])
  useEffect(() => {
    if (busy || confirm || !order || !['PENDING', 'DISPENSING'].includes(order.status) && order.payment_state !== 'CHECKING_PAYMENT') return
    const timer = setInterval(() => { if (!document.hidden) void load(true) }, 3_000)
    return () => clearInterval(timer)
  }, [load, order?.status, order?.payment_state, busy, confirm])
  async function act() {
    const action = confirm
    if (!action) return
    setConfirm(null)
    if (action === 'reorder') {
      const result = await run(() => controller.request((token, signal) => terminalPurchaseApi.reorder(token, orderId, cart.version, true, signal)))
      if (result) { await refresh(); navigate('/browse') }
    } else {
      const result = await run(() => controller.request((token, signal) => action === 'cancel' ? terminalPurchaseApi.cancel(token, orderId, signal) : terminalPurchaseApi.collect(token, orderId, signal, quote?.quote)))
      if (result) { setOrder(result); void refreshSummary(); void refresh() }
      else void load()
    }
  }
  async function startCollection() {
    setQuote(null)
    if (order?.collection_reserved_until) {
      const details = await run(() => controller.request((token, signal) => terminalPurchaseApi.collectionQuote(token, orderId, signal)))
      if (!details) return
      setQuote(details)
    }
    setConfirm('collect')
  }
  const collectible = !!order && awaitingCollection(order) && Date.parse(order.collection_deadline!) > Date.now() && order.can_collect === true
  if (readError && !order) return <PageLoadFailure app="kiosk" />
  return <KioskFrame title={t('details')} back={back}><div className="terminal-orders">
    <div className="terminal-orders-toolbar"><h1>{t('details')}</h1><Button pending={reading && !!order} disabled={busy} onClick={() => void load()}>{t('refresh')}</Button></div>
    {order && <RefreshFailure area="order" failed={!!readError} pending={reading} retry={() => void load()} />}
    {error && <Alert>{t(error)}</Alert>}
    {!order ? <BrandLoading>{t('checking')}</BrandLoading> : <><div className="terminal-order-scroll"><OrderSummary order={order} />{isUnfinishedCheckout(order) && <CheckoutRecovery order={order} updated={setOrder} />}</div><div className="terminal-order-actions">
      {order.status === 'PENDING' && !isUnfinishedCheckout(order) && <Button disabled={busy || reading || !!readError} onClick={() => setConfirm('cancel')}>{t('cancel')}</Button>}
      <Button disabled={busy || cartBusy} onClick={() => setConfirm('reorder')}>{t('reorder')}</Button>
      {collectible && <Button variant="primary" pending={busy} disabled={busy || reading || !!readError} onClick={() => void startCollection()}>{t(order.collection_reserved_until ? 'checkPickupHere' : 'collect')}</Button>}
    </div></>}
  </div>{confirm && !warning && <CatalogueModal title={t(confirm === 'cancel' ? 'cancelTitle' : confirm === 'reorder' ? 'reorderTitle' : 'collect')} close={() => setConfirm(null)}>
    {confirm === 'collect' && quote ? <CollectionPacks collection={quote} language={i18n.language} />
      : <p>{t(confirm === 'cancel' ? order?.collection_reserved_until && order.paid_at ? 'cancelRemaining' : 'cancelBody' : confirm === 'reorder' ? 'reorderBody' : 'collectNotice')}</p>}
    <div className="terminal-order-confirm"><Button onClick={() => setConfirm(null)}>{t('back')}</Button>{!(confirm === 'collect' && quote?.pack_count === 0) &&
      <Button variant="primary" pending={busy || cartBusy} onClick={() => void act()}>{t('confirm')}</Button>}</div>
  </CatalogueModal>}</KioskFrame>
}
