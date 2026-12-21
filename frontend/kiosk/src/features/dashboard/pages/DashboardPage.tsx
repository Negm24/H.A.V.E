import { ClockIcon, PrescriptionClipboardIcon, ShoppingCartIcon, UserRoundIcon } from '@have/shared/ui/icons'
import { useTranslation } from '@have/shared/i18n'
import { useNavigate } from 'react-router-dom'
import { Button } from '@have/shared/ui/controls'
import { KioskFrame } from '../../../layouts/KioskFrame'
import { useSession } from '../../session/hooks/use-session'
import { useCollectionSummary } from '../../orders/hooks/use-collection-summary'
import '../styles/collection.css'

export function DashboardPage() {
  const { t } = useTranslation('dashboard')
  const { state } = useSession()
  const { summary, failed, pending, refresh } = useCollectionSummary()
  const navigate = useNavigate()
  const ready = summary?.at_terminal_count ?? 0
  const elsewhere = summary?.elsewhere_count ?? 0
  const flexible = !!summary?.flexible_collection_count
  const unpaid = summary?.awaiting_payment_count ?? 0
  const kioskNames = summary?.ready_elsewhere_terminals?.map(terminal => terminal.display_name).join(' · ')
  const goToOrders = (view: string) => navigate('/profile/orders?view=' + view)

  function collect() {
    if (ready === 1 && summary?.ready_order_id) {
      navigate('/profile/orders/' + summary.ready_order_id, { state: { fromDashboard: true } })
    } else goToOrders('ready')
  }

  return <KioskFrame title={t('dashboard')}>
    <div className="page-heading">
      <h1>{t('hello')} <bdi>{state.customer?.first_name}</bdi></h1>
      <span className="identity-badge">{t('signedIn')}</span>
    </div>
    {failed && <div className="dashboard-summary-error">
      <p role="status">{t('summaryUnavailable')}</p>
      <Button pending={pending} onClick={() => void refresh()}>{t('retrySummary')}</Button>
    </div>}
    {(ready > 0 || elsewhere > 0 || unpaid > 0) && <div className="dashboard-order-actions">
      {ready > 0 && <Button variant="primary" onClick={collect}>
        <ShoppingCartIcon />
        <span><strong>{t('collectOrder')}</strong><span>{t(flexible ? 'checkStockHere' : 'collectHere', { count: ready })}</span></span>
      </Button>}
      {elsewhere > 0 && <Button onClick={() => goToOrders('elsewhere')}>
        <ShoppingCartIcon />
        <span><strong>{t(flexible ? 'otherPickupOrders' : 'ordersElsewhere')}</strong><span className="dashboard-kiosk-names">{flexible ? t('checkStockHere') : kioskNames}</span></span>
      </Button>}
      {unpaid > 0 && <Button onClick={() => goToOrders('unpaid')}>
        <ClockIcon />
        <span><strong>{t('paymentWaiting', { count: unpaid })}</strong><span>{t('reviewUnpaid')}</span></span>
      </Button>}
    </div>}
    <div className="home-grid">
      <Button className="home-card" onClick={() => navigate('/profile')}><span className="card-icon"><UserRoundIcon /></span><strong>{t('profile')}</strong><span>{t('profileDescription')}</span></Button>
      <Button className="home-card" onClick={() => navigate('/prescriptions')}><span className="card-icon"><PrescriptionClipboardIcon /></span><strong>{t('prescriptions')}</strong></Button>
      <Button className="home-card" onClick={() => navigate('/browse')}><strong>{t('browse')}</strong></Button>
      <Button className="home-card" disabled><strong>{t('insurance')}</strong><span>{t('comingLater')}</span></Button>
    </div>
  </KioskFrame>
}
