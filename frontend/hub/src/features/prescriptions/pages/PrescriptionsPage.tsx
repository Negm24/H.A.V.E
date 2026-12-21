import { BrandLoading, PageLoadFailure, RefreshFailure, SadMark } from '@have/shared/brand'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from '@have/shared/i18n'
import { Alert, Button } from '@have/shared/ui/controls'
import { CatalogueModal } from '@have/shared/ui/catalogue'
import { ApiError } from '@have/shared/api'
import { hubPrescriptionApi, hubPurchaseApi, isHostedCheckoutUrl, type CustomerPrescription, type HubPrescriptionHistory, type HubPrescriptionView, type PurchaseTerminal } from '@have/shared/api/purchase'
import { useSession } from '../../../app/providers'
import '../styles/prescriptions.css'
import { NearestKiosk } from '../components/NearestKiosk'
import { KioskCards } from '../components/KioskCards'
import { RefreshCwIcon } from '@have/shared/ui/icons'
import { HistoryPagination } from '../../../components/HistoryPagination'

function prescriptionLabel(record:CustomerPrescription) {
  if(record.status!=='ACTIVE')return record.status
  const orders=record.order_summaries??[]
  if(orders.some(order=>order.status==='PENDING'&&order.paid_at))return 'paidAwaitingCollection'
  if(orders.some(order=>['DISPENSING','REVIEW_REQUIRED'].includes(order.status)))return 'orderInProgress'
  if(record.lines.some(line=>line.held_packs>0))return 'packsInOrder'
  return record.status
}

function PrescriptionStatus({label,status,illustrate=false}:{label:string;status:string;illustrate?:boolean}) {
  const {t}=useTranslation('prescriptions')
  if(label==='paidAwaitingCollection')return <span className="hub-rx-status is-paid-collection"><span className="hub-rx-paid">{t('paidShort')}</span><span className="hub-rx-awaiting"> · {t('awaitingCollectionShort')}</span></span>
  return <span className={`hub-rx-status is-${status.toLowerCase()} have-brand-feedback`}>{illustrate && ['EXPIRED','REVOKED'].includes(status) && <SadMark size={28} title="" />}{t(label)}</span>
}

function PrescriptionIcon({ kind = 'prescription' }: { kind?: 'prescription' | 'arrow' | 'back' | 'refresh' | 'location' | 'check' | 'medicine' | 'clock' | 'info' | 'chevron' }) {
  if(kind==='refresh')return <RefreshCwIcon className="hub-rx-icon is-refresh"/>
  const paths = {
    prescription:<><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></>,
    arrow:<><path d="M5 12h14m-6-6 6 6-6 6"/></>,
    back:<><path d="M19 12H5m6-6-6 6 6 6"/></>,
    location:<><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    check:<path d="m5 12 4 4L19 6"/>,
    medicine:<><path d="M10.5 20.5a6.364 6.364 0 0 1-9-9l10-10a6.364 6.364 0 0 1 9 9Z"/><path d="m8.5 8.5 7 7"/></>,
    clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    info:<><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/></>,
    chevron:<path d="m8 10 4 4 4-4"/>,
  }
  return <svg className={`hub-rx-icon is-${kind}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[kind]}</svg>
}

function usePrescriptionHistory(view: HubPrescriptionView, page: number, revision: number) {
  const { session, customer } = useSession()
  const key = `${customer?.id ?? ''}:${view}:${page}`
  const [snapshot, setSnapshot] = useState({
    key: '', data: null as HubPrescriptionHistory | null, loading: true, failed: false,
  })
  useEffect(() => {
    const controller = new AbortController()
    setSnapshot(previous => ({ key, data: previous.key === key ? previous.data : null, loading: true, failed: false }))
    void session.authorized(token => hubPrescriptionApi.history(token, view, page, controller.signal), true)
      .then(data => { if (!controller.signal.aborted) setSnapshot({ key, data, loading: false, failed: false }) })
      .catch(() => {
        if (!controller.signal.aborted) setSnapshot(previous => ({ ...previous, loading: false, failed: true }))
      })
    return () => controller.abort()
  }, [key, page, revision, session, view])
  return snapshot.key === key ? snapshot : { data: null, loading: true, failed: false }
}

export function PrescriptionsPage() {
  const { t, i18n } = useTranslation('prescriptions')
  const { session, customer } = useSession()
  const [tab, setTab] = useState<'current' | 'previous'>('current')
  const tabList = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(1)
  const [claimPage, setClaimPage] = useState(1)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [confirmClaim, setConfirmClaim] = useState<string | null>(null)
  const active = useRef<AbortController | null>(null)
  const history = usePrescriptionHistory(tab, page, revision)
  const claims = usePrescriptionHistory('unclaimed', claimPage, revision)
  const { data, loading } = history
  const loadFailed = history.failed || claims.failed
  const refresh = () => setRevision(value => value + 1)
  const switchTab = (next: typeof tab) => { if (next !== tab) { setTab(next); setPage(1) } }
  const showTabs = !(history.failed && claims.failed && !data && !claims.data)
  useLayoutEffect(() => {
    const list = tabList.current
    const selected = list?.querySelector<HTMLButtonElement>('[aria-selected="true"]')
    if (!list || !selected) return
    const measure = () => {
      list.style.setProperty('--rx-tab-x', `${selected.offsetLeft}px`)
      list.style.setProperty('--rx-tab-width', `${selected.offsetWidth}px`)
      list.dataset.measured = 'true'
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(list)
    for (const button of list.querySelectorAll('button')) observer.observe(button)
    return () => observer.disconnect()
  }, [tab, i18n.language, showTabs])
  useEffect(() => {
    const controller = new AbortController()
    active.current = controller
    return () => controller.abort()
  }, [customer?.id])
  const claim = async () => {
    if (!confirmClaim || busy) return
    const signal = active.current?.signal
    setBusy(true)
    setError('')
    try {
      await session.authorized(token => hubPrescriptionApi.claim(token, confirmClaim, signal))
      if (!signal?.aborted) {
        setConfirmClaim(null); setTab('current'); setPage(1)
        if (claims.data?.unclaimed.length === 1 && claimPage > 1 && claims.data.next === null) setClaimPage(claimPage - 1)
        refresh()
      }
    } catch { if (!signal?.aborted) setError(t('claimError')) }
    finally { if (!signal?.aborted) setBusy(false) }
  }
  const rows = data?.prescriptions ?? []
  if (!showTabs) return <PageLoadFailure app="hub" />
  return <section className="hub-prescriptions">
    <Link className="hub-rx-back" to="/dashboard"><PrescriptionIcon kind="back"/>{t('home')}</Link>
    <div className="hub-rx-heading"><div><span className="hub-rx-eyebrow"><PrescriptionIcon/>{t('library')}</span><h1>{t('title')}</h1><p>{t('intro')}</p></div><Button className="hub-rx-refresh" pending={loading || claims.loading} onClick={refresh}><PrescriptionIcon kind="refresh"/>{t('refresh')}</Button></div>
    <RefreshFailure area="prescriptions" failed={loadFailed} pending={loading || claims.loading} retry={refresh} />
    {error && <Alert>{error}</Alert>}
    {(!!claims.data?.unclaimed.length || claimPage > 1) && <section className="hub-rx-claim"><div className="hub-rx-claim-heading"><span className="hub-rx-feature-icon"><PrescriptionIcon/></span><div><h2>{t('claimTitle')}</h2><p>{t('claimHint', {phone:customer?.phone_number})}</p></div></div>
      {claims.data?.unclaimed.map(row => <div className="hub-rx-claim-row" key={row.id}><span><bdi>{row.reference}</bdi><small>{t('issued')} {new Date(row.issued_at).toLocaleDateString(i18n.language)}</small></span><Button variant="primary" onClick={() => setConfirmClaim(row.id)}>{t('claim')}<PrescriptionIcon kind="arrow"/></Button></div>)}
      <HistoryPagination page={claimPage} next={claims.data?.next ?? null} pending={claims.loading || busy} onPage={setClaimPage} label={t('claimTitle')} />
    </section>}
    <div ref={tabList} className="hub-rx-tabs" role="tablist" aria-label={t('title')}>{(['current', 'previous'] as const).map(value => <button key={value} id={`hub-rx-tab-${value}`} role="tab" aria-selected={tab === value} aria-controls={`hub-rx-panel-${value}`} tabIndex={tab === value ? 0 : -1} onClick={() => switchTab(value)} onKeyDown={event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
      event.preventDefault()
      const next = event.key === 'Home' ? 'current' : event.key === 'End' ? 'previous' : value === 'current' ? 'previous' : 'current'
      switchTab(next)
      document.getElementById(`hub-rx-tab-${next}`)?.focus()
    }}>{t(value)}</button>)}</div>
    {['current', 'previous'].filter(value => value !== tab).map(value => <div key={value} id={`hub-rx-panel-${value}`} role="tabpanel" aria-labelledby={`hub-rx-tab-${value}`} hidden/>)}
    <div key={tab} id={`hub-rx-panel-${tab}`} role="tabpanel" aria-labelledby={`hub-rx-tab-${tab}`} tabIndex={0} className="hub-rx-panel">
      {!data && loading && <div className="hub-rx-loading"><BrandLoading>{t('loading')}</BrandLoading></div>}
      {data && !rows.length && <div className="hub-rx-empty"><span className="hub-rx-feature-icon"><PrescriptionIcon kind={tab === 'current' ? 'prescription' : 'clock'}/></span><h2>{t('empty')}</h2><p>{t(tab === 'current' ? 'emptyCurrentHint' : 'emptyPreviousHint')}</p></div>}
      <div className="hub-rx-list">{rows.map(row => <Link className="hub-rx-card" key={row.id} to={`/prescriptions/${row.id}`}>
        <span className="hub-rx-card-icon"><PrescriptionIcon/></span>
        <div className="hub-rx-card-body"><div className="hub-rx-card-top"><PrescriptionStatus label={row.status !== 'ACTIVE' ? row.status : row.awaiting_collection ? 'paidAwaitingCollection' : row.order_in_progress ? 'orderInProgress' : row.has_held_packs ? 'packsInOrder' : row.status} status={row.status}/><small>{t('issued')} {new Date(row.issued_at).toLocaleDateString(i18n.language)}</small></div><h2>{i18n.language === 'ar' && row.doctor.name_ar || `${row.doctor.first_name ?? ''} ${row.doctor.last_name ?? ''}`}</h2><p>{i18n.language === 'ar' && row.clinic.name_ar || row.clinic.name}</p><bdi>{row.reference}</bdi></div>
        <div className="hub-rx-card-end"><small><PrescriptionIcon kind="clock"/>{t('expires')} {new Date(row.expires_at).toLocaleDateString(i18n.language)}</small><span className="hub-rx-open">{t('openPrescription')}<PrescriptionIcon kind="arrow"/></span></div>
      </Link>)}</div>
      <HistoryPagination page={page} next={data?.next ?? null} pending={loading || busy} onPage={setPage} label={t(tab)} />
    </div>
    {confirmClaim && <CatalogueModal className="hub-rx-modal" title={t('claim')} close={busy ? undefined : () => setConfirmClaim(null)}><p>{t('claimConfirm', {phone:customer?.phone_number})}</p><div className="hub-rx-actions"><Button disabled={busy} onClick={() => setConfirmClaim(null)}>{t('back')}</Button><Button variant="primary" pending={busy} onClick={() => void claim()}>{t('claim')}</Button></div></CatalogueModal>}
  </section>
}

export function PrescriptionDetailPage() {
  const { prescriptionId = '' } = useParams()
  const { t, i18n } = useTranslation('prescriptions')
  const { session, customer } = useSession()
  const navigate = useNavigate()
  const [record, setRecord] = useState<CustomerPrescription | null>(null)
  const [noKiosksNotice,setNoKiosksNotice] = useState(false)
  const notifiedPrescriptions = useRef(new Set<string>())
  const [coverage, setCoverage] = useState<Record<string, 'all'|'some'|'none'|'unknown'>>({})
  const [machines, setMachines] = useState<PurchaseTerminal[]>([])
  const [machine, setMachine] = useState('')
  const [quantities, setQuantities] = useState<Record<number, string>>({})
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [recordFailed, setRecordFailed] = useState(false)
  const [machineFailed, setMachineFailed] = useState(false)
  const [machinesLoading, setMachinesLoading] = useState(true)
  const [machineRevision, setMachineRevision] = useState(0)
  const [review, setReview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [revision, setRevision] = useState(0)
  const active = useRef<AbortController | null>(null)
  const editedLines = useRef(new Set<number>())
  const recommendedSelection = useRef(false)
  useEffect(() => { editedLines.current.clear(); setQuantities({}); setRecord(null); setMachine('') }, [prescriptionId, customer?.id])
  const submission = useRef<Parameters<typeof hubPrescriptionApi.checkout>[1] | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    active.current = controller
    setLoading(true)
    setError('')
    void session.authorized(token => hubPrescriptionApi.detail(token, prescriptionId, machine || undefined, controller.signal), true)
      .then(rx => { if (!controller.signal.aborted) { setRecord(rx); setRecordFailed(false);
        if(recommendedSelection.current){recommendedSelection.current=false;const needed=rx.lines.filter(line=>line.available_packs>0);if(!needed.length||needed.some(line=>line.purchase_limit<line.available_packs))setError(t('selectionChanged'))}
        setQuantities(before => Object.fromEntries(rx.lines.map(line => [line.id, editedLines.current.has(line.id) ? before[line.id] ?? '' : String(machine ? line.purchase_limit || '' : line.available_packs || '')])));
      } })
      .catch(() => { if (!controller.signal.aborted) setRecordFailed(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [prescriptionId, machine, revision, customer?.id])
  useEffect(() => {
    const controller = new AbortController()
    setMachinesLoading(true)
    void session.authorized(token => hubPurchaseApi.terminals(token, controller.signal), true)
      .then(result => { if (!controller.signal.aborted) { setMachines(result); setMachineFailed(false) } })
      .catch(() => { if (!controller.signal.aborted) setMachineFailed(true) })
      .finally(() => { if (!controller.signal.aborted) setMachinesLoading(false) })
    return () => controller.abort()
  }, [session, customer?.id, machineRevision])
  const machineIds = machines.map(item=>item.serial_number).join('|')
  useEffect(() => {
    const controller = new AbortController()
    setCoverage({})
    if (record?.status !== 'ACTIVE'||!record.lines.some(line=>line.available_packs>0)) return () => controller.abort()
    void session.authorized(token=>hubPrescriptionApi.coverage(token,prescriptionId,controller.signal),true)
      .then(rows=>{if(!controller.signal.aborted)setCoverage(Object.fromEntries(rows.map(row=>[row.serial_number,row.coverage])))})
      .catch(()=>{if(!controller.signal.aborted)setCoverage(Object.fromEntries(machineIds.split('|').filter(Boolean).map(serial=>[serial,'unknown'])))})
    return () => controller.abort()
  }, [machineIds, prescriptionId, customer?.id, record?.status, record?.lines.map(line=>line.available_packs).join(','), revision])
  useEffect(() => {
    const key=`${customer?.id}:${prescriptionId}`
    const confirmed=machines.length>0 && machines.every(item=>coverage[item.serial_number] && coverage[item.serial_number]!=='unknown')
    const unavailable=confirmed && machines.every(item=>item.is_disabled||item.maintenance||item.maintenance_enabled||coverage[item.serial_number]==='none')
    if(record?.status==='ACTIVE' && record.lines.some(line=>line.available_packs>0) && unavailable && !notifiedPrescriptions.current.has(key)) {
      notifiedPrescriptions.current.add(key)
      setNoKiosksNotice(true)
    }
  },[coverage,machineIds,record?.status,prescriptionId,customer?.id])
  const canShop=record?.status==='ACTIVE'&&record.lines.some(line=>line.available_packs>0)
  const outstanding=(record?.order_summaries??[]).filter(order=>['PENDING','DISPENSING','REVIEW_REQUIRED'].includes(order.status))
  const selected = record?.lines.filter(line => Number(quantities[line.id]) > 0) ?? []
  const invalid = selected.some(line => !Number.isInteger(Number(quantities[line.id])) || Number(quantities[line.id]) > line.purchase_limit)
  const total = selected.reduce((sum, line) => sum + Number(line.price) * Number(quantities[line.id]), 0)
  const locked = busy || uncertain
  const verifiedStock = !recordFailed && !machineFailed
  const chosenMachine = machines.find(item => item.serial_number === machine)
  const collectionAddress = chosenMachine && (i18n.language === 'ar' ? chosenMachine.address_ar : chosenMachine.address_en)
  const purchaseStep = machine && selected.length && !invalid && !loading ? 2 : machine ? 1 : 0
  const pay = async () => {
    if (!record || busy || !machine || !selected.length || invalid || loading || recordFailed || machineFailed) return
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
  if (recordFailed && !record) return <PageLoadFailure app="hub" />
  return <section className="hub-prescriptions"><Link className="hub-rx-back" to="/prescriptions"><PrescriptionIcon kind="back"/>{t('title')}</Link>
    {record && <RefreshFailure area="prescription" failed={recordFailed} pending={loading} retry={() => setRevision(value => value + 1)} />}
    {canShop && <RefreshFailure area="kiosks" failed={machineFailed} pending={machinesLoading} retry={() => setMachineRevision(value => value + 1)} />}
    {error && <Alert>{error} <Link to="/orders">{t('orders')}</Link></Alert>}
    {loading && <div className="hub-rx-loading"><BrandLoading>{t('loading')}</BrandLoading></div>}
    {noKiosksNotice && <CatalogueModal className="hub-rx-modal" title={t('noKiosksTitle')} close={()=>setNoKiosksNotice(false)}><p>{t('noKiosksMessage')}</p><p>{t('pharmacyAlternative')}</p><div className="hub-rx-actions"><Button variant="primary" onClick={()=>setNoKiosksNotice(false)}>{t('ok')}</Button></div></CatalogueModal>}
    {record && <>
      <div className="hub-rx-heading hub-rx-detail-heading"><div><span className="hub-rx-eyebrow"><PrescriptionIcon/>{t('prescription')}</span><h1>{record.patient.first_name} {record.patient.last_name}</h1><bdi className="hub-rx-reference">{record.reference}</bdi></div><PrescriptionStatus label={prescriptionLabel(record)} status={record.status} illustrate/></div>
      <div className="hub-rx-clinic"><div><span>{t('prescribedBy')}</span><strong>{i18n.language === 'ar' && record.doctor.name_ar || `${record.doctor.first_name ?? ''} ${record.doctor.last_name ?? ''}`}</strong></div><div><span>{t('clinic')}</span><strong>{i18n.language === 'ar' && record.clinic.name_ar || record.clinic.name}</strong></div><div><span>{t('expires')}</span><strong>{new Date(record.expires_at).toLocaleDateString(i18n.language)}</strong></div></div>
      {!!outstanding.length&&<section className="hub-rx-order-progress" aria-label={t('yourPrescriptionOrders')}>{outstanding.map(order=><article key={order.id}><span className="hub-rx-feature-icon"><PrescriptionIcon kind="medicine"/></span><div><h2>{order.paid_at&&order.status==='PENDING'?<PrescriptionStatus label="paidAwaitingCollection" status="ACTIVE"/>:t('orderInProgress')}</h2><strong>{order.kiosk_name}</strong><p dir="auto">{i18n.language==='ar'?order.address_ar:order.address_en}</p>{order.paid_at&&order.collection_deadline&&<small>{t('collectBefore')} {new Date(order.collection_deadline).toLocaleString(i18n.language)}</small>}<bdi>{order.order_number}</bdi></div><Link className="hub-rx-order-action" to={`/orders/${order.id}`}>{t(order.paid_at&&order.status==='PENDING'?'openPickupOrder':'viewOrder')}<PrescriptionIcon kind="arrow"/></Link></article>)}</section>}
      {canShop ? <>
        <ol className="hub-rx-steps" aria-label={t('purchaseSteps')}>{['stepKiosk', 'stepMedicines', 'stepReview'].map((key, index) => <li key={key} className={index === purchaseStep ? 'is-current' : index < purchaseStep ? 'is-done' : ''} aria-current={index === purchaseStep ? 'step' : undefined}><span>{index < purchaseStep ? <PrescriptionIcon kind="check"/> : index + 1}</span><b>{t(key)}</b></li>)}</ol>
        <NearestKiosk key={`${customer?.id}:${prescriptionId}`} machines={machines} coverage={coverage} onRefresh={()=>setRevision(value=>value+1)} hidden={!!machine||locked||!verifiedStock||noKiosksNotice} onSelect={value=>{recommendedSelection.current=true;setMachine(value);setReview(false)}}/>
        <KioskCards coverage={coverage} machines={machines} selected={machine} disabled={locked || !verifiedStock} onSelect={value=>{setMachine(value);setReview(false)}}/>
      </> : <p className="hub-rx-record-notice"><PrescriptionIcon kind="info"/>{t(record.status==='ACTIVE'?'allPacksOrdered':'inactiveHint')}</p>}
      <div className="hub-rx-section-heading"><div><h2>{t('yourMedicines')}</h2><p>{t(canShop ? machine ? 'selectHint' : 'chooseBeforeSelect' : 'recordHint')}</p></div><span>{record.lines.length}</span></div>
      <div className="hub-rx-medicines">{record.lines.map(line => {
        const instructions = i18n.language === 'ar' ? line.instructions_ar ?? line.instructions : line.instructions
        const invalidQuantity = !!machine && Number(quantities[line.id]) > 0 && (!Number.isInteger(Number(quantities[line.id])) || Number(quantities[line.id]) > line.purchase_limit)
        return <article className={`hub-rx-medicine ${Number(quantities[line.id]) > 0 ? 'is-selected' : ''}`} data-selected={Number(quantities[line.id]) > 0} key={line.id}>
        <div className="hub-rx-medicine-heading"><span className="hub-rx-product-image">{line.image_url ? <img src={line.image_url} alt=""/> : <PrescriptionIcon kind="medicine"/>}</span><div dir="ltr"><h2>{line.name_en}</h2><p className="hub-rx-strength">{line.strength}</p><p>{line.dosage_form} · {line.pack_description}</p></div>{Number(quantities[line.id]) > 0 && <span className="hub-rx-selection-mark" aria-hidden="true"><PrescriptionIcon kind="check"/></span>}</div>
        {!!instructions?.trim() && <div className="hub-rx-directions"><span>{t('doctorInstructions')}</span><p dir="auto">{instructions}</p></div>}
        <div className="hub-rx-supply">{line.available_packs>0&&<div><strong>{line.available_packs}</strong><span>{t('remaining')}</span></div>}{line.held_packs>0&&<div><strong>{line.held_packs}</strong><span>{t('packsAlreadyOrdered')}</span></div>}{line.available_packs===0&&line.held_packs===0&&<div><PrescriptionIcon kind="check"/><span>{t('supplyCollected')}</span></div>}</div>
        {machine && <p className={`hub-rx-stock ${loading ? 'is-updating' : line.unavailable_reason ? 'is-unavailable' : 'is-available'}`}><PrescriptionIcon kind={loading ? 'refresh' : line.unavailable_reason ? 'info' : 'check'}/><span>{loading ? t('checkingStock') : line.unavailable_reason ? t(line.unavailable_reason) : t('inStock',{count:line.stock_quantity})}</span></p>}
        {canShop && line.available_packs>0 && <div className="hub-rx-choice"><label className="hub-rx-include"><input type="checkbox" checked={Number(quantities[line.id]) > 0} disabled={locked || loading || !machine || line.purchase_limit < 1 && !Number(quantities[line.id])} onChange={event => {editedLines.current.add(line.id);setQuantities(before => ({...before,[line.id]:event.target.checked ? String(line.purchase_limit) : ''}))}}/>{t('include')}</label><label className="hub-rx-quantity">{t('packs')}<input type="number" inputMode="numeric" min={1} max={line.purchase_limit} step={1} aria-invalid={invalidQuantity} aria-describedby={machine && !loading && (line.purchase_limit > 0 || invalidQuantity) ? `rx-quantity-hint-${line.id}` : undefined} value={quantities[line.id] ?? ''} disabled={locked || loading || !machine || line.purchase_limit < 1} onChange={event => {editedLines.current.add(line.id);setQuantities(before => ({...before,[line.id]:event.target.value}))}}/></label><div className="hub-rx-price"><strong><bdi>{line.price} EGP</bdi></strong><small>{t('perPack')}</small></div></div>}
        {canShop && line.available_packs>0 && machine && !loading && (line.purchase_limit > 0 || invalidQuantity) && <p id={`rx-quantity-hint-${line.id}`} className={`hub-rx-quantity-hint ${invalidQuantity ? 'is-invalid' : ''}`}>{line.purchase_limit > 0 ? t('quantityHint', {count:line.purchase_limit}) : t('quantityUnavailable')}</p>}
      </article>})}</div>
      {!!record.orders.length && <div className="hub-rx-linked-orders"><h2>{t('relatedOrders')}</h2>{record.orders.map(id => <Link key={id} to={`/orders/${id}`}><PrescriptionIcon/>{t('viewOrder')} · <bdi>{id.slice(-8)}</bdi><PrescriptionIcon kind="arrow"/></Link>)}</div>}
      {canShop && !!machine && !!selected.length && <div className="hub-rx-checkout"><div><span>{t('selected',{count:selected.length})}</span><strong><bdi>{total.toFixed(2)} EGP</bdi></strong></div><Button variant="primary" disabled={locked || loading || !verifiedStock || invalid} onClick={() => setReview(true)}>{t('review')}<PrescriptionIcon kind="arrow"/></Button></div>}
      {review && <CatalogueModal className="hub-rx-modal" title={t('review')} close={locked ? undefined : () => setReview(false)}><div className="hub-rx-review-location"><PrescriptionIcon kind="location"/><div><small>{t('collectionAt')}</small><strong>{chosenMachine?.display_name}</strong><span className="hub-rx-review-address" dir="auto">{collectionAddress}</span></div></div><div className="hub-rx-review-lines">{selected.map(line => <div key={line.id}><span dir="auto">{line.name_en}<small>{line.strength}</small></span><strong>{t('packCount',{count:Number(quantities[line.id])})}</strong></div>)}</div><div className="hub-rx-review-total"><span>{t('total')}</span><strong><bdi>{total.toFixed(2)} EGP</bdi></strong></div><p className="hub-rx-payment-note"><PrescriptionIcon kind="info"/>{t('paymentNote')}</p>{error && <Alert>{error} <Link to="/orders">{t('orders')}</Link></Alert>}<div className="hub-rx-actions"><Button disabled={locked} onClick={() => setReview(false)}>{t('back')}</Button><Button variant="primary" pending={busy} disabled={loading || invalid} onClick={() => void pay()}>{t(uncertain ? 'retry' : 'pay')}</Button></div></CatalogueModal>}
    </>}
  </section>
}
