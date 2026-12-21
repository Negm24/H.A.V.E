import { BrandLoading, PageLoadFailure, RefreshFailure } from '@have/shared/brand'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from '@have/shared/i18n'
import { terminalPurchaseApi } from '@have/shared/api/purchase'
import { useScreenReady } from '@have/shared/telemetry/react'
import { Button } from '@have/shared/ui/controls'
import { KioskFrame } from '../../../layouts/KioskFrame'
import { useSession } from '../../session/hooks/use-session'
import { useOrderOperation } from '../hooks/use-order-operation'
import { OrderStatus } from '../components/OrderStatus'
import '../styles/orders.css'

type View = 'all' | 'ready' | 'unpaid' | 'elsewhere'

export function OrderHistoryPage() {
  const [params] = useSearchParams()
  const filter = params.get('view')
  const view = filter === 'ready' || filter === 'unpaid' || filter === 'elsewhere' ? filter : 'all'
  return <OrderHistory key={view} view={view} />
}

function OrderHistory({ view }: { view: View }) {
  const { t } = useTranslation('orders')
  const navigate = useNavigate()
  const { controller, state } = useSession()
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof terminalPurchaseApi.history>> | null>(null)
  const [page, setPage] = useState(1)
  const [failedPage, setFailedPage] = useState(1)
  const { run, busy, error } = useOrderOperation(state.customer?.id)
  useScreenReady(loaded !== null && !error, 'order_history')

  const load = useCallback(async (requestedPage: number) => {
    const result = await run(() => controller.request((token, signal) => terminalPurchaseApi.history(token, { view, page: requestedPage }, signal)), false)
    if (result) {
      setLoaded(result)
      setPage(requestedPage)
    } else setFailedPage(requestedPage)
  }, [controller, run, view])
  useEffect(() => {
    const start = setTimeout(() => void load(1), 0)
    return () => clearTimeout(start)
  }, [load])

  const hasFlexible = loaded?.results.some(order => !!order.collection_reserved_until)
  const title = t(view === 'all' ? 'history' : hasFlexible && (view === 'ready' || view === 'elsewhere')
    ? 'pickupOrders' : `historyViews.${view}`)
  if (error && !loaded) return <PageLoadFailure app="kiosk" />
  return <KioskFrame title={title} back={view === 'all' ? '/profile' : '/dashboard'}>
    <div className="terminal-orders">
      <div className="terminal-orders-toolbar"><h1>{title}</h1><Button pending={busy && !!loaded} disabled={busy} onClick={() => void load(page)}>{t('refresh')}</Button></div>
      {loaded && <RefreshFailure area="orders" failed={!!error} pending={busy} retry={() => void load(failedPage)} />}
      {!loaded ? <BrandLoading>{t('checking')}</BrandLoading> : <div className="terminal-order-list" key={page}>
        {!loaded.results.length && <p>{t(view === 'all' ? 'noOrders' : 'noOrdersInView')}</p>}
        {loaded.results.map(order => <Button key={order.id} className="terminal-order-row" onClick={() => navigate(`/profile/orders/${order.id}`, { state: { orderHistoryView: view } })}>
          <strong><bdi>{order.order_number}</bdi></strong><span>{order.terminal.display_name}</span><OrderStatus order={order} /><b>{order.customer_payable_amount} {t('currency')}</b>
        </Button>)}
      </div>}
      {loaded && (page > 1 || loaded.next !== null) && <nav className="terminal-history-pages" aria-label={title}>
        <Button disabled={busy || page < 2} onClick={() => void load(page - 1)}>{t('previousPage')}</Button>
        <span aria-live="polite">{t('pageNumber', { page })}</span>
        <Button disabled={busy || loaded.next === null} onClick={() => { if (loaded.next !== null) void load(loaded.next) }}>{t('nextPage')}</Button>
      </nav>}
    </div>
  </KioskFrame>
}
