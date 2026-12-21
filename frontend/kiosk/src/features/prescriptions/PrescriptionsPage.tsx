import { BrandLoading, PageLoadFailure, RefreshFailure, SadMark } from '@have/shared/brand'
import { openHostedPayment } from '../orders/components/HostedPayment'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError } from '@have/shared/api'
import { terminalPrescriptionApi as api, isHostedCheckoutUrl, type CustomerPrescription } from '@have/shared/api/purchase'
import { useTranslation } from '@have/shared/i18n'
import { Alert, Button, Dialog } from '@have/shared/ui/controls'
import { PrescriptionClipboardIcon, RefreshCwIcon } from '@have/shared/ui/icons'
import { KioskFrame } from '../../layouts/KioskFrame'
import { useSession } from '../session/hooks/use-session'
import './prescriptions.css'

type Submission = Parameters<typeof api.checkout>[2]
const views = ['current', 'previous', 'unclaimed'] as const
type View = (typeof views)[number]
export function PrescriptionsPage() {
  const { t, i18n } = useTranslation('prescriptions')
  const { controller, state } = useSession()
  const navigate = useNavigate()
  const [list, setList] = useState<Awaited<ReturnType<typeof api.history>> | null>(null)
  const [record, setRecord] = useState<CustomerPrescription | null>(null)
  const [view, setView] = useState<View>('current')
  const [page, setPage] = useState(1)
  const [requested, setRequested] = useState<{ view: View; page: number }>({ view: 'current', page: 1 })
  const [claimId, setClaimId] = useState<string | null>(null)
  const [quantities, setQuantities] = useState<Record<number, number>>({})
  const [review, setReview] = useState(false)
  const [print, setPrint] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [failedId, setFailedId] = useState<string | null>(null)
  const [failedRead, setFailedRead] = useState<'list' | 'detail' | null>(null)
  const attempt = useRef<Submission | null>(null)
  const generation = useRef(0)
  const running = useRef(false)
  const privacy = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const touch = useCallback(() => {
    clearTimeout(privacy.current)
    privacy.current = setTimeout(() => { if (controller.isPayment()) touch(); else controller.reset() }, 60_000)
  }, [controller])
  useEffect(() => {
    touch()
    return () => { generation.current++; clearTimeout(privacy.current) }
  }, [touch])
  const date = (value: string) => new Date(value).toLocaleDateString(i18n.language)
  async function operation<T,>(work: () => Promise<T>, read?: 'list' | 'detail'): Promise<T | undefined> {
    if (running.current) return
    running.current = true
    const current = generation.current
    setBusy(true); setError('')
    try {
      const result = await work()
      if (current === generation.current && controller.getSnapshot().phase === 'customer') {
        if (read) setFailedRead(null)
        return result
      }
    } catch (cause) {
      if (current === generation.current) {
        if (read) setFailedRead(read)
        else setError(cause instanceof ApiError && /saved.*card|saved.*payment/i.test(cause.message) ? 'savedCard' : 'error')
      }
    } finally {
      running.current = false
      if (current === generation.current) setBusy(false)
    }
  }
  async function load(nextView = view, nextPage = page) {
    setRequested({ view: nextView, page: nextPage })
    const data = await operation(() => controller.request((token, signal) => api.history(token, { view: nextView, page: nextPage }, signal)), 'list')
    if (data) {
      setList(data)
      setView(nextView)
      setPage(nextPage)
    }
  }
  useEffect(() => { const timer = setTimeout(() => void load(), 0); return () => clearTimeout(timer) }, []) // Session-owned page is remounted on every visit.
  async function open(id: string) {
    setFailedId(id)
    const data = await operation(() => controller.request((token, signal) => api.detail(token, id, signal)), 'detail')
    if (!data) return
    setRecord(data); setFailedId(null); setReview(false); attempt.current = null
    setQuantities(Object.fromEntries(data.lines.map(line => [line.id, data.status === 'ACTIVE' ? line.purchase_limit : 0])))
  }
  async function attach() {
    if (!claimId) return
    const id = claimId
    const result = await operation(async () => {
      await controller.request((token, signal) => api.claim(token, id, signal))
      return true
    })
    if (result) { setClaimId(null); await open(id) }
  }
  async function pay() {
    if (!record || running.current) return
    const body = attempt.current ?? {
      lines: record.lines.filter(line => quantities[line.id]).map(line => ({ line_id: line.id, quantity: quantities[line.id]! })),
      language: i18n.language === 'ar' ? 'ar' as const : 'en' as const,
      print_requested: print, idempotency_key: crypto.randomUUID(),
      return_simulator_id: new URLSearchParams(window.location.search).get('terminal') ?? undefined,
    }
    let rejection = 0
    attempt.current = body
    const result = await operation(async () => {
      try {
        const response = await controller.request((token, signal) => api.checkout(token, record.id, body, signal))
        if (response.checkout_url && !isHostedCheckoutUrl(response.checkout_url)) throw new ApiError('Invalid payment destination', 503)
        return response
      } catch (cause) {
        if (cause instanceof ApiError && [400, 403, 404, 409, 429].includes(cause.status)) { rejection = cause.status; attempt.current = null }
        throw cause
      }
    })
    if (result) {
      if (result.checkout_url) openHostedPayment(result.checkout_url, result.order)
      else navigate('/profile/orders/' + result.order.id)
    } else if (attempt.current) setError('paymentError')
    else if (rejection === 409) {
      // A definitive rejection permits a fresh review, with current stock.
      const updated = await operation(() => controller.request((token, signal) => api.detail(token, record.id, signal)))
      if (updated) {
        setError('changed')
        setRecord(updated); setReview(false)
        setQuantities(previous => Object.fromEntries(updated.lines.map(line => [line.id, Math.min(previous[line.id] ?? 0, line.purchase_limit)])))
      }
    }
  }
  const selected = record?.lines.filter(line => quantities[line.id]) ?? []
  const packs = selected.reduce((sum, line) => sum + quantities[line.id]!, 0)
  const total = (selected.reduce((sum, line) => sum + Math.round(Number(line.price) * 100) * quantities[line.id]!, 0) / 100).toFixed(2)
  const rows = list?.prescriptions ?? []
  const orders = record?.order_summaries.filter(order => ['PENDING', 'DISPENSING', 'REVIEW_REQUIRED'].includes(order.status)) ?? []
  const fullyOrdered = !!record && orders.length > 0 && record.lines.every(line => line.available_packs === 0)
  const canBuy = record?.status === 'ACTIVE' && record.lines.some(line => line.purchase_limit > 0)
  const name = (doctor: { first_name: string; last_name: string; name_ar?: string }) => i18n.language === 'ar' && doctor.name_ar || [doctor.first_name, doctor.last_name].filter(Boolean).join(' ')
  function badge(status: string, waiting = false, illustrate = false) {
    return waiting ? <span className="trx-status trx-paid"><span>{t('paid')}</span><span>{t('waiting')}</span></span> : <span className={'trx-status have-brand-feedback trx-' + status.toLowerCase()}>{illustrate && ['EXPIRED','REVOKED'].includes(status) && <SadMark size={30} title="" />}{t(status)}</span>
  }
  if (failedRead && !list && !record) return <PageLoadFailure app="kiosk" />
  return <KioskFrame title={t('title')} back={record ? undefined : '/dashboard'} onInteraction={touch}>
    <div className="trx">
      <header className="trx-heading">
        <h1>{record ? name(record.doctor) : t('title')}</h1>
        {record ? <Button disabled={busy || !!attempt.current} onClick={() => { setRecord(null); setReview(false); void load() }}>{t('title')}</Button> :
          <Button disabled={busy} onClick={() => void load()}><RefreshCwIcon />{t('retry')}</Button>}
      </header>
      <RefreshFailure area={failedRead === 'detail' ? 'prescription' : 'prescriptions'} failed={!!failedRead} pending={busy} retry={() => failedRead === 'detail' && failedId ? void open(failedId) : void load(requested.view, requested.page)} />
      {error && <Alert>{t(error)}{!record && <Button disabled={busy} onClick={() => failedId ? void open(failedId) : void load()}>{t('retry')}</Button>}</Alert>}
      {!record ? <>
        <nav className="trx-tabs">{views.map(value => <Button key={value} aria-pressed={view === value} disabled={busy} onClick={() => { if (view !== value) void load(value, 1) }}>{t(value)}</Button>)}</nav>
        <div className="trx-scroll" key={view + page}>
          {!list ? <BrandLoading>{t('loading')}</BrandLoading> : <>
            {list.unclaimed.map(row => <article className="trx-record" key={row.id}><PrescriptionClipboardIcon /><div><bdi>{row.reference}</bdi><p>{t('issued')} {date(row.issued_at)}</p></div><Button disabled={busy} onClick={() => setClaimId(row.id)}>{t('claim')}</Button></article>)}
            {rows.map(row => <article className="trx-record" key={row.id}><PrescriptionClipboardIcon /><div>{badge(row.status, row.status === 'ACTIVE' && row.awaiting_collection)}<h2>{name(row.doctor)}</h2><p>{i18n.language === 'ar' && row.clinic.name_ar || row.clinic.name} · {date(row.issued_at)}</p></div>
              <div className="trx-record-actions"><Button disabled={busy} pending={busy && failedId === row.id && !claimId} onClick={() => void open(row.id)}>{t('open')}</Button>{row.status === 'ACTIVE' && row.collection_order_id && row.collection_here && <Button variant="primary" onClick={() => navigate('/profile/orders/' + row.collection_order_id)}>{t('collect')}</Button>}</div></article>)}
            {!rows.length && !list.unclaimed.length && <p>{t(view === 'unclaimed' ? 'noUnclaimed' : 'empty')}</p>}
          </>}
        </div>
        {list && (page > 1 || list.next !== null) && <nav className="terminal-history-pages" aria-label={t(view)}>
          <Button disabled={busy || page < 2} onClick={() => void load(view, page - 1)}>{t('orders:previousPage')}</Button>
          <span aria-live="polite">{t('orders:pageNumber', { page })}</span>
          <Button disabled={busy || list.next === null} onClick={() => { if (list.next !== null) void load(view, list.next) }}>{t('orders:nextPage')}</Button>
        </nav>}
      </> : <>
        <div className="trx-meta">{badge(record.status, false, true)}<span>{i18n.language === 'ar' && record.clinic.name_ar || record.clinic.name}</span><span>{t('expires')} {date(record.expires_at)}</span></div>
        <div className={'trx-workspace' + (!canBuy ? ' trx-workspace--readonly' : '')} key={review ? 'review' : 'selection'}>
          <section className="trx-scroll" aria-label={t(fullyOrdered ? 'orderedMedicines' : 'selection')}>
            {orders.map(order => <article className="trx-order" key={order.id}>
              {order.paid_at && order.status === 'PENDING' ? badge('ACTIVE', true) : <strong>{order.order_number}</strong>}
              <p>{order.at_this_terminal ? order.kiosk_name : t('elsewhere', { name: order.kiosk_name })}</p>
              <Button variant="primary" onClick={() => navigate('/profile/orders/' + order.id)}>{t(record.status === 'ACTIVE' && order.status === 'PENDING' && order.at_this_terminal && order.paid_at && order.collection_required && !!order.collection_deadline && new Date(order.collection_deadline).getTime() > Date.now() ? 'collect' : 'viewOrder')}</Button>
            </article>)}
            {(review ? selected : fullyOrdered ? record.lines.filter(line => line.held_packs > 0) : record.lines).map(line => <article key={line.id} className={'trx-medicine' + (quantities[line.id] ? ' is-selected' : '')}>
              <div className="trx-medicine-title"><div><h2>{line.name_en} <small>{line.strength}</small></h2><p>{line.pack_description}</p></div>{!review && canBuy && line.available_packs > 0 && <input type="checkbox" aria-label={t('include', { name: line.name_en })} checked={!!quantities[line.id]} disabled={!canBuy || !line.purchase_limit || busy || !!attempt.current} onChange={event => setQuantities(previous => ({ ...previous, [line.id]: event.target.checked ? line.purchase_limit : 0 }))} />}</div>
              {line.held_packs > 0 && <p className="trx-held-count">{t('heldCount', { count: line.held_packs })}</p>}
              {canBuy && line.available_packs > 0 && <div className="trx-medicine-bottom"><span>{line.price} {t('currency')} <small>{t('perPack')}</small></span>
                {review ? <b>× {quantities[line.id]}</b> : quantities[line.id] ? <div className="trx-stepper"><Button aria-label={t('minus', { name: line.name_en })} disabled={busy || !!attempt.current} onClick={() => setQuantities(previous => ({ ...previous, [line.id]: Math.max(0, previous[line.id]! - 1) }))}>−</Button><output>{quantities[line.id]}</output><Button aria-label={t('plus', { name: line.name_en })} disabled={quantities[line.id]! >= line.purchase_limit || busy || !!attempt.current} onClick={() => setQuantities(previous => ({ ...previous, [line.id]: previous[line.id]! + 1 }))}>+</Button></div> : null}
              </div>}
              {!review && <><p className={line.purchase_limit < line.available_packs ? 'trx-warning' : ''}>{fullyOrdered ? '' : line.unavailable_reason ? t(line.unavailable_reason) : t('available', { available: line.purchase_limit, remaining: line.available_packs })}</p>
                <details><summary>{t('details')}</summary><p dir="auto">{i18n.language === 'ar' && line.instructions_ar || line.instructions}</p><p>{t('supply', { authorized: line.authorized_packs, dispensed: line.dispensed_packs, refills: line.refills_remaining })}</p></details></>}
            </article>)}
            {!canBuy && <p className="trx-explanation">{t(record.status !== 'ACTIVE' ? 'inactive' : record.lines.some(line => line.held_packs) ? 'held' : 'noStock')}</p>}
            {review && <div className="trx-receipt"><span>{t('email')}</span><bdi className="trx-email">{state.customer?.email}</bdi><fieldset disabled={busy || !!attempt.current}><legend>{t('receipt')}</legend><label><input type="radio" name="trx-receipt" checked={print} onChange={() => setPrint(true)} />{t('print')}</label><label><input type="radio" name="trx-receipt" checked={!print} onChange={() => setPrint(false)} />{t('emailOnly')}</label></fieldset></div>}
          </section>
          {canBuy && <aside className="trx-summary">
            <h2>{t(review ? 'review' : 'selection')}</h2><p aria-live="polite">{t('selected', { count: packs })}</p>
            <strong className="trx-total"><bdi>{total}</bdi> <small>{t('currency')}</small></strong>

            {canBuy && (review ? <Button variant="primary" pending={busy} disabled={!packs} onClick={() => void pay()}>{t('pay', { total })}</Button> : <Button variant="primary" disabled={busy || !packs} onClick={() => setReview(true)}>{t('review')}</Button>)}
            {review && <Button disabled={busy || !!attempt.current} onClick={() => setReview(false)}>{t('back')}</Button>}
            <small>{t(review ? 'notice' : 'privacy')}</small>
          </aside>}
        </div>
      </>}
    </div>
    {claimId && <Dialog title={t('claimTitle')}><p>{t('claimBody', { phone: state.customer?.phone_number })}</p><bdi>{list?.unclaimed.find(row => row.id === claimId)?.reference}</bdi><Button disabled={busy} onClick={() => setClaimId(null)}>{t('cancel')}</Button><Button variant="primary" pending={busy} onClick={() => void attach()}>{t('confirm')}</Button></Dialog>}
  </KioskFrame>
}
