import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from '@have/shared/i18n'
import { Alert, Button } from '@have/shared/ui/controls'
import { CatalogueModal } from '@have/shared/ui/catalogue'
import { ApiError } from '@have/shared/api'
import { hubPrescriptionApi, hubPurchaseApi, isHostedCheckoutUrl, type CustomerPrescription, type PrescriptionList, type PurchaseTerminal } from '@have/shared/api/purchase'
import { useSession } from '../../../app/providers'
import '../styles/prescriptions.css'

function PrescriptionIcon({ kind = 'prescription' }: { kind?: 'prescription' | 'arrow' | 'back' | 'refresh' | 'location' | 'check' | 'medicine' | 'clock' | 'info' | 'chevron' }) {
  const paths = {
    prescription:<><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></>,
    arrow:<><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    back:<><path d="M19 12H5m6-6-6 6 6 6"/></>,
    refresh:<><path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 11-1l3 3M4 15l3 3a7 7 0 0 0 11-1"/></>,
    location:<><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    check:<path d="m5 12 4 4L19 6"/>,
    medicine:<><path d="M10.5 20.5a6.364 6.364 0 0 1-9-9l10-10a6.364 6.364 0 0 1 9 9Z"/><path d="m8.5 8.5 7 7"/></>,
    clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    info:<><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/></>,
    chevron:<path d="m8 10 4 4 4-4"/>,
  }
  return <svg className={`hub-rx-icon is-${kind}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[kind]}</svg>
}

export function PrescriptionsPage() {
  const { t, i18n } = useTranslation('prescriptions')
  const { session, customer } = useSession()
  const [data, setData] = useState<PrescriptionList | null>(null)
  const [tab, setTab] = useState('current')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [confirmClaim, setConfirmClaim] = useState<string | null>(null)
  const active = useRef<AbortController | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    active.current = controller
    setError('')
    void session.authorized(token => hubPrescriptionApi.list(token, controller.signal), true)
      .then(result => { if (!controller.signal.aborted) setData(result) })
      .catch(() => { if (!controller.signal.aborted) setError(t('loadError')) })
    return () => controller.abort()
  }, [revision, customer?.id])
  const claim = async () => {
    if (!confirmClaim || busy) return
    setBusy(true)
    try {
      await session.authorized(token => hubPrescriptionApi.claim(token, confirmClaim, active.current?.signal))
      if (!active.current?.signal.aborted) { setConfirmClaim(null); setRevision(value => value + 1) }
    } catch { if (!active.current?.signal.aborted) setError(t('claimError')) }
    finally { if (!active.current?.signal.aborted) setBusy(false) }
  }
  const rows = data?.prescriptions.filter(row => (row.status === 'ACTIVE') === (tab === 'current')) ?? []
  return <section className="hub-prescriptions">
    <Link className="hub-rx-back" to="/dashboard"><PrescriptionIcon kind="back"/>{t('home')}</Link>
    <div className="hub-rx-heading"><div><span className="hub-rx-eyebrow"><PrescriptionIcon/>{t('library')}</span><h1>{t('title')}</h1><p>{t('intro')}</p></div><Button className="hub-rx-refresh" onClick={() => setRevision(value => value + 1)}><PrescriptionIcon kind="refresh"/>{t('refresh')}</Button></div>
    {error && <Alert>{error}</Alert>}
    {!!data?.unclaimed.length && <section className="hub-rx-claim"><div className="hub-rx-claim-heading"><span className="hub-rx-feature-icon"><PrescriptionIcon/></span><div><h2>{t('claimTitle')}</h2><p>{t('claimHint', {phone:customer?.phone_number})}</p></div></div>
      {data.unclaimed.map(row => <div className="hub-rx-claim-row" key={row.id}><span><bdi>{row.reference}</bdi><small>{t('issued')} {new Date(row.issued_at).toLocaleDateString(i18n.language)}</small></span><Button variant="primary" onClick={() => setConfirmClaim(row.id)}>{t('claim')}<PrescriptionIcon kind="arrow"/></Button></div>)}
    </section>}
    <div className="hub-rx-tabs" role="tablist" aria-label={t('title')}>{['current', 'previous'].map(value => <button key={value} id={`hub-rx-tab-${value}`} role="tab" aria-selected={tab === value} aria-controls={`hub-rx-panel-${value}`} tabIndex={tab === value ? 0 : -1} onClick={() => setTab(value)} onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      event.preventDefault()
      const next = event.key === 'Home' ? 'current' : event.key === 'End' ? 'previous' : value === 'current' ? 'previous' : 'current'
      setTab(next)
      document.getElementById(`hub-rx-tab-${next}`)?.focus()
    }}>{t(value)}{data && <span>{data.prescriptions.filter(row => (row.status === 'ACTIVE') === (value === 'current')).length}</span>}</button>)}</div>
    {['current', 'previous'].filter(value => value !== tab).map(value => <div key={value} id={`hub-rx-panel-${value}`} role="tabpanel" aria-labelledby={`hub-rx-tab-${value}`} hidden/>)}
    <div key={tab} id={`hub-rx-panel-${tab}`} role="tabpanel" aria-labelledby={`hub-rx-tab-${tab}`} tabIndex={0} className="hub-rx-panel">
      {!data && !error && <div className="hub-rx-loading" role="status"><PrescriptionIcon kind="refresh"/>{t('loading')}</div>}
      {data && !rows.length && <div className="hub-rx-empty"><span className="hub-rx-feature-icon"><PrescriptionIcon kind={tab === 'current' ? 'prescription' : 'clock'}/></span><h2>{t('empty')}</h2><p>{t(tab === 'current' ? 'emptyCurrentHint' : 'emptyPreviousHint')}</p></div>}
      <div className="hub-rx-list">{rows.map(row => <Link className="hub-rx-card" key={row.id} to={`/prescriptions/${row.id}`}>
        <span className="hub-rx-card-icon"><PrescriptionIcon/></span>
        <div className="hub-rx-card-body"><div className="hub-rx-card-top"><span className={`hub-rx-status is-${row.status.toLowerCase()}`}>{t(row.status)}</span><small>{t('issued')} {new Date(row.issued_at).toLocaleDateString(i18n.language)}</small></div><h2>{i18n.language === 'ar' && row.doctor.name_ar || `${row.doctor.first_name ?? ''} ${row.doctor.last_name ?? ''}`}</h2><p>{i18n.language === 'ar' && row.clinic.name_ar || row.clinic.name}</p><bdi>{row.reference}</bdi></div>
        <div className="hub-rx-card-end"><small><PrescriptionIcon kind="clock"/>{t('expires')} {new Date(row.expires_at).toLocaleDateString(i18n.language)}</small><span className="hub-rx-open">{t('openPrescription')}<PrescriptionIcon kind="arrow"/></span></div>
      </Link>)}</div>
    </div>
    {confirmClaim && <CatalogueModal className="hub-rx-modal" title={t('claim')} close={busy ? undefined : () => setConfirmClaim(null)}><p>{t('claimConfirm', {phone:customer?.phone_number})}</p><div className="hub-rx-actions"><Button disabled={busy} onClick={() => setConfirmClaim(null)}>{t('back')}</Button><Button variant="primary" disabled={busy} onClick={() => void claim()}>{t('claim')}</Button></div></CatalogueModal>}
  </section>
}

export function PrescriptionDetailPage() {
  const { prescriptionId = '' } = useParams()
  const { t, i18n } = useTranslation('prescriptions')
  const { session, customer } = useSession()
  const navigate = useNavigate()
  const [record, setRecord] = useState<CustomerPrescription | null>(null)
  const [machines, setMachines] = useState<PurchaseTerminal[]>([])
  const [machine, setMachine] = useState('')
  const [quantities, setQuantities] = useState<Record<number, string>>({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [revision, setRevision] = useState(0)
  const active = useRef<AbortController | null>(null)
  const submission = useRef<Parameters<typeof hubPrescriptionApi.checkout>[1] | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    active.current = controller
    setLoading(true)
    setError('')
    void Promise.all([
      session.authorized(token => hubPrescriptionApi.detail(token, prescriptionId, machine || undefined, controller.signal), true),
      session.authorized(token => hubPurchaseApi.terminals(token, controller.signal), true),
    ]).then(([rx, terminals]) => { if (!controller.signal.aborted) { setRecord(rx); setMachines(terminals); setLoading(false) } })
      .catch(() => { if (!controller.signal.aborted) { setError(t('loadError')); setLoading(false) } })
    return () => controller.abort()
  }, [prescriptionId, machine, revision, customer?.id])
  const selected = record?.lines.filter(line => Number(quantities[line.id]) > 0) ?? []
  const invalid = selected.some(line => !Number.isInteger(Number(quantities[line.id])) || Number(quantities[line.id]) > line.purchase_limit)
  const total = selected.reduce((sum, line) => sum + Number(line.price) * Number(quantities[line.id]), 0)
  const locked = busy || uncertain
  const chosenMachine = machines.find(item => item.serial_number === machine)
  const collectionAddress = chosenMachine && (i18n.language === 'ar' ? chosenMachine.address_ar : chosenMachine.address_en)
  const purchaseStep = machine && selected.length && !invalid && !loading ? 2 : machine ? 1 : 0
  const pay = async () => {
    if (!record || busy || !machine || !selected.length || invalid || loading) return
    if (!submission.current) submission.current = { terminal_serial:machine, language:i18n.language === 'ar' ? 'ar' : 'en',
      idempotency_key:crypto.randomUUID(), lines:selected.map(line => ({line_id:line.id, quantity:Number(quantities[line.id])})) }
    setBusy(true)
    setError('')
    try {
      const result = await session.authorized(token => hubPrescriptionApi.checkout(token, submission.current!, active.current?.signal))
      if (active.current?.signal.aborted) return
      if (!result.checkout_url || !isHostedCheckoutUrl(result.checkout_url)) { navigate(`/orders/${result.order.id}`); return }
      window.location.assign(result.checkout_url)
    } catch (failure) {
      if (active.current?.signal.aborted) return
      if (failure instanceof ApiError && [400, 404, 409].includes(failure.status)) {
        submission.current = null
        setError(t('selectionChanged'))
        setRevision(value => value + 1)
      } else { setUncertain(true); setError(t('checkoutUncertain')) }
    } finally { if (!active.current?.signal.aborted) setBusy(false) }
  }
  return <section className="hub-prescriptions"><Link className="hub-rx-back" to="/prescriptions"><PrescriptionIcon kind="back"/>{t('title')}</Link>
    {error && <Alert>{error} <Link to="/orders">{t('orders')}</Link></Alert>}
    {loading && <div className="hub-rx-loading" role="status"><PrescriptionIcon kind="refresh"/>{t('loading')}</div>}
    {record && <>
      <div className="hub-rx-heading hub-rx-detail-heading"><div><span className="hub-rx-eyebrow"><PrescriptionIcon/>{t('prescription')}</span><h1>{record.patient.first_name} {record.patient.last_name}</h1><bdi className="hub-rx-reference">{record.reference}</bdi></div><span className={`hub-rx-status is-${record.status.toLowerCase()}`}>{t(record.status)}</span></div>
      <div className="hub-rx-clinic"><div><span>{t('prescribedBy')}</span><strong>{i18n.language === 'ar' && record.doctor.name_ar || `${record.doctor.first_name ?? ''} ${record.doctor.last_name ?? ''}`}</strong></div><div><span>{t('clinic')}</span><strong>{i18n.language === 'ar' && record.clinic.name_ar || record.clinic.name}</strong></div><div><span>{t('expires')}</span><strong>{new Date(record.expires_at).toLocaleDateString(i18n.language)}</strong></div></div>
      {record.status === 'ACTIVE' ? <>
        <ol className="hub-rx-steps" aria-label={t('purchaseSteps')}>{['stepKiosk', 'stepMedicines', 'stepReview'].map((key, index) => <li key={key} className={index === purchaseStep ? 'is-current' : index < purchaseStep ? 'is-done' : ''} aria-current={index === purchaseStep ? 'step' : undefined}><span>{index < purchaseStep ? <PrescriptionIcon kind="check"/> : index + 1}</span><b>{t(key)}</b></li>)}</ol>
        <div className={`hub-rx-machine ${machine ? 'has-machine' : ''}`}><span className="hub-rx-feature-icon"><PrescriptionIcon kind="location"/></span><div><label htmlFor="rx-collection-kiosk">{t('chooseKiosk')}</label><p id="rx-kiosk-hint">{chosenMachine ? <span className="hub-rx-destination"><strong>{chosenMachine.display_name}</strong><span dir="auto">{collectionAddress}</span></span> : t('kioskHint')}</p><select id="rx-collection-kiosk" aria-describedby="rx-kiosk-hint" value={machine} disabled={locked} onChange={event => {setMachine(event.target.value); setReview(false)}}><option value="">{t('chooseKiosk')}</option>{machines.map(item => <option key={item.serial_number} value={item.serial_number} disabled={item.is_disabled || item.maintenance || item.maintenance_enabled}>{item.display_name} · {i18n.language === 'ar' ? item.address_ar : item.address_en}</option>)}</select></div></div>
      </> : <p className="hub-rx-record-notice"><PrescriptionIcon kind="info"/>{t('inactiveHint')}</p>}
      <div className="hub-rx-section-heading"><div><h2>{t('yourMedicines')}</h2><p>{t(record.status === 'ACTIVE' ? machine ? 'selectHint' : 'chooseBeforeSelect' : 'recordHint')}</p></div><span>{record.lines.length}</span></div>
      <div className="hub-rx-medicines">{record.lines.map(line => {
        const instructions = i18n.language === 'ar' ? line.instructions_ar ?? line.instructions : line.instructions
        const invalidQuantity = Number(quantities[line.id]) > 0 && (!Number.isInteger(Number(quantities[line.id])) || Number(quantities[line.id]) > line.purchase_limit)
        return <article className={`hub-rx-medicine ${Number(quantities[line.id]) > 0 ? 'is-selected' : ''}`} data-selected={Number(quantities[line.id]) > 0} key={line.id}>
        <div className="hub-rx-medicine-heading"><span className="hub-rx-product-image">{line.image_url ? <img src={line.image_url} alt=""/> : <PrescriptionIcon kind="medicine"/>}</span><div dir="ltr"><h2>{line.name_en}</h2><p className="hub-rx-strength">{line.strength}</p><p>{line.dosage_form} · {line.pack_description}</p></div>{Number(quantities[line.id]) > 0 && <span className="hub-rx-selection-mark" aria-hidden="true"><PrescriptionIcon kind="check"/></span>}</div>
        {!!instructions?.trim() && <div className="hub-rx-directions"><span>{t('doctorInstructions')}</span><p dir="auto">{instructions}</p></div>}
        <div className="hub-rx-supply"><div><strong>{line.available_packs}</strong><span>{t('remaining')}</span></div><details className="hub-rx-balance-details"><summary>{t('balanceDetails')}<PrescriptionIcon kind="chevron"/></summary><dl className="hub-rx-balances">{[['authorized',line.authorized_packs],['dispensed',line.dispensed_packs],['held',line.held_packs],['remaining',line.available_packs],['refills',line.refills_remaining]].map(([label,value]) => <div key={label}><dt>{t(String(label))}</dt><dd>{value}</dd></div>)}</dl><p>{t('refillHint')}</p></details></div>
        {machine && <p className={`hub-rx-stock ${loading ? 'is-updating' : line.unavailable_reason ? 'is-unavailable' : 'is-available'}`}><PrescriptionIcon kind={loading ? 'refresh' : line.unavailable_reason ? 'info' : 'check'}/><span>{loading ? t('checkingStock') : line.unavailable_reason ? t(line.unavailable_reason) : t('inStock',{count:line.stock_quantity})}</span></p>}
        {record.status === 'ACTIVE' && <div className="hub-rx-choice"><label className="hub-rx-include"><input type="checkbox" checked={Number(quantities[line.id]) > 0} disabled={locked || loading || !machine || line.purchase_limit < 1 && !Number(quantities[line.id])} onChange={event => setQuantities(before => ({...before,[line.id]:event.target.checked ? String(line.purchase_limit) : ''}))}/>{t('include')}</label><label className="hub-rx-quantity">{t('packs')}<input type="number" inputMode="numeric" min={1} max={line.purchase_limit} step={1} aria-invalid={invalidQuantity} aria-describedby={machine && !loading && (line.purchase_limit > 0 || invalidQuantity) ? `rx-quantity-hint-${line.id}` : undefined} value={quantities[line.id] ?? ''} disabled={locked || loading || !machine || line.purchase_limit < 1} onChange={event => setQuantities(before => ({...before,[line.id]:event.target.value}))}/></label><div className="hub-rx-price"><strong><bdi>{line.price} EGP</bdi></strong><small>{t('perPack')}</small></div></div>}
        {record.status === 'ACTIVE' && machine && !loading && (line.purchase_limit > 0 || invalidQuantity) && <p id={`rx-quantity-hint-${line.id}`} className={`hub-rx-quantity-hint ${invalidQuantity ? 'is-invalid' : ''}`}>{line.purchase_limit > 0 ? t('quantityHint', {count:line.purchase_limit}) : t('quantityUnavailable')}</p>}
      </article>})}</div>
      {!!record.orders.length && <div className="hub-rx-linked-orders"><h2>{t('relatedOrders')}</h2>{record.orders.map(id => <Link key={id} to={`/orders/${id}`}><PrescriptionIcon/>{t('viewOrder')} · <bdi>{id.slice(-8)}</bdi><PrescriptionIcon kind="arrow"/></Link>)}</div>}
      {record.status === 'ACTIVE' && !!machine && !!selected.length && <div className="hub-rx-checkout"><div><span>{t('selected',{count:selected.length})}</span><strong><bdi>{total.toFixed(2)} EGP</bdi></strong></div><Button variant="primary" disabled={locked || loading || !machine || !selected.length || invalid} onClick={() => setReview(true)}>{t('review')}<PrescriptionIcon kind="arrow"/></Button></div>}
      {review && <CatalogueModal className="hub-rx-modal" title={t('review')} close={locked ? undefined : () => setReview(false)}><div className="hub-rx-review-location"><PrescriptionIcon kind="location"/><div><small>{t('collectionAt')}</small><strong>{chosenMachine?.display_name}</strong><span className="hub-rx-review-address" dir="auto">{collectionAddress}</span></div></div><div className="hub-rx-review-lines">{selected.map(line => <div key={line.id}><span dir="auto">{line.name_en}<small>{line.strength}</small></span><strong>{t('packCount',{count:Number(quantities[line.id])})}</strong></div>)}</div><div className="hub-rx-review-total"><span>{t('total')}</span><strong><bdi>{total.toFixed(2)} EGP</bdi></strong></div><p className="hub-rx-payment-note"><PrescriptionIcon kind="info"/>{t('paymentNote')}</p>{error && <Alert>{error} <Link to="/orders">{t('orders')}</Link></Alert>}<div className="hub-rx-actions"><Button disabled={locked} onClick={() => setReview(false)}>{t('back')}</Button><Button variant="primary" disabled={busy || loading || invalid} onClick={() => void pay()}>{t(uncertain ? 'retry' : 'pay')}</Button></div></CatalogueModal>}
    </>}
  </section>
}
