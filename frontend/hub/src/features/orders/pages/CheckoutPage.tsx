import { useEffect, useRef, useState, type FormEvent } from 'react'
import { BrandLoading } from '@have/shared/brand'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { hubPurchaseApi, isHostedCheckoutUrl } from '@have/shared/api/purchase'
import { ApiError } from '@have/shared/api'
import { recordFeature, useScreenReady } from '@have/shared/telemetry/react'
import { useTranslation } from '@have/shared/i18n'
import { Alert, Button } from '@have/shared/ui/controls'
import { Field } from '@have/shared/ui/forms'
import { useSession } from '../../../app/providers'
import { useHubCatalogue } from '../../catalogue/hooks/use-catalogue'
import '../styles/orders.css'

export function CheckoutPage() {
  const { t, i18n } = useTranslation('hubPurchase'), { customer, session } = useSession(), navigate = useNavigate()
  const { terminal, cart, cartError, loading, refresh, openCart, busy: cartBusy } = useHubCatalogue()
  useScreenReady(!loading && !!cart && !cartError)
  const [email, setEmail] = useState(customer?.email ?? ''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const key = useRef<{ terminal: string; version: string; id: string } | null>(null), active = useRef<AbortController | null>(null)
  const [needsReview, setNeedsReview] = useState(false), [checkPayment, setCheckPayment] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const warning = useRef<HTMLDivElement>(null)
  const focusWarning = useRef(false)
  const stockWasAvailable = useRef(false)
  const blockedByStock = !!cart?.has_issues || needsReview
  const canPay = !!cart?.items.length && !blockedByStock && !checkPayment && !cartError && !loading && !cartBusy && !refreshing && !busy
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    if (!cart || cartError || loading) return
    if (cart.has_issues && stockWasAvailable.current) focusWarning.current = true
    stockWasAvailable.current = !cart.has_issues
    if (!blockedByStock || !focusWarning.current || !warning.current) return
    focusWarning.current = false
    warning.current.focus({ preventScroll: true })
    warning.current.scrollIntoView({ block: 'nearest' })
  }, [blockedByStock, cart, cartError, loading])
  if (!terminal) return <Navigate to="/browse" replace />
  const recheck = async () => {
    setRefreshing(true)
    try { await refresh() } finally { setRefreshing(false) }
  }
  const pay = async (event: FormEvent) => {
    event.preventDefault()
    if (!canPay || active.current || !cart) return
    recordFeature('checkout_start')
    const controller = new AbortController(); active.current = controller; setBusy(true); setError('')
    if (!key.current || key.current.version !== cart.version || key.current.terminal !== terminal.serial_number) key.current = { terminal: terminal.serial_number, version: cart.version, id: crypto.randomUUID() }
    try {
      const result = await session.authorized(token => hubPurchaseApi.checkout(token, { terminal_serial: terminal.serial_number, cart_version: cart.version, email: email.trim(), language: i18n.language === 'ar' ? 'ar' : 'en', print_requested: false, idempotency_key: key.current!.id }, controller.signal))
      if (controller.signal.aborted) return
      if (!result.checkout_url) { navigate(`/orders/${result.order.id}`, { replace: true }); return }
      if (!isHostedCheckoutUrl(result.checkout_url)) { navigate(`/orders/${result.order.id}`, { replace: true, state: { notice: 'unsafeCheckout' } }); return }
      // Kashier alone collects test card information. No PAN/CVV field exists in Hub.
      window.location.assign(result.checkout_url)
    } catch (failure) {
      if (controller.signal.aborted) return
      const conflict = failure instanceof ApiError && failure.status === 409
      const pendingOrder = failure instanceof ApiError && ['CHECKOUT_EXISTS', 'PAYMENT_CHECKING'].includes(failure.code ?? '')
      if (conflict && !pendingOrder) {
        key.current = null
        focusWarning.current = true
        setNeedsReview(true)
      } else {
        setCheckPayment(true)
        setError(failure instanceof ApiError && failure.status === 503 ? 'paymentUnavailable' : 'checkoutCheckPrevious')
      }
      await refresh()
    } finally {
      if (active.current === controller) active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }
  return <section className="hub-checkout"><Link to="/browse/categories">← {t('backToBrowse')}</Link><h1>{t('checkout')}</h1>
    <div className="hub-order-terminal"><strong>{t('collectionTerminal')}: {terminal.display_name}</strong><p>{i18n.language === 'ar' ? terminal.address_ar : terminal.address_en}</p><Link to="/browse">{t('changeTerminal')}</Link></div>
    {error && <Alert>{t(error)} <Link to="/orders">{t('checkPreviousPayment')}</Link></Alert>}
    {cartError ? <Alert>{t('cartUnavailable')} <Button pending={refreshing} onClick={() => void recheck()}>{t('refresh')}</Button></Alert>
    : loading || !cart ? <BrandLoading>{t('loading')}</BrandLoading> : <>
      {!cart.items.length ? <p>{t('emptyCart')}</p> : <div className="hub-checkout-items">{cart.items.map(item => <div key={item.product_id}><span>{i18n.language === 'ar' ? item.product?.name_ar : item.product?.name_en} × {item.quantity}</span><b>{item.line_total} {cart.currency}</b></div>)}</div>}
      {blockedByStock && <div className="hub-checkout-stock-warning" ref={warning} tabIndex={-1}>
        <Alert>
          <strong>{t(cart.has_issues ? 'cartIssues' : 'checkoutConflict')}</strong>
          {cart.has_issues && <ul>{cart.items.filter(item => item.issues?.length).map(item => <li key={item.product_id}>
            {item.product ? i18n.language === 'ar' ? item.product.name_ar : item.product.name_en : t('unavailableCartItem')}
            {' — '}{item.issues.map(issue => t(`cartIssueReason.${issue}`, { defaultValue: t('cartIssueReason.unavailable') })).join(' · ')}
          </li>)}</ul>}
        </Alert>
      </div>}
      <form className="hub-form" onSubmit={event => void pay(event)}><Field type="email" label={t('email')} required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" dir="ltr" />
        <p className="hub-muted">{t('hostedInfo')}</p><div className="hub-checkout-total"><span>{t('total')}</span><strong>{cart.total} {cart.currency}</strong></div>
        {blockedByStock ? <Button type="button" variant="primary" disabled={busy} onClick={() => { openCart(); setNeedsReview(false) }}>{t('reviewCart')}</Button>
          : (!checkPayment || busy) && <Button variant="primary" pending={busy} disabled={!canPay}>{t('payKashier')}</Button>}
      </form>
    </>}
  </section>
}
