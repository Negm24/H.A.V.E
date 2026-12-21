import { useScreenReady } from '@have/shared/telemetry/react'
import { SadMark } from '@have/shared/brand'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Button } from '@have/shared/ui/controls'
import { ownerApi, type AdminRecord, type OwnerAction } from '@have/shared/api/owner'
import { amount, date, rowId, text, useRead, useRecords, useTask } from '../../../app/hooks'
import { rows } from '../../../components/charts'
import { Badge, Details, Dialog, PageHeader, Pagination, Panel, ReadState, RecordsTable, SearchBar } from '../../../components/ui'

import { CollectionPolicyCard } from '../components/CollectionPolicyCard'
import { ReservationRequests, ReservationReview, type ReservationTarget } from '../components/ReservationRequests'

export function OrdersPage() {
  const location = useLocation(), navigate = useNavigate(), [customerScope, setCustomerScope] = useState<string>(() => typeof location.state?.customerId === 'string' ? location.state.customerId : '')
  const params = new URLSearchParams(location.search)
  const [attention, setAttention] = useState(params.get('financial_attention') || '')
  const [status, setStatus] = useState(params.get('status') || ''), [selected, setSelected] = useState<ReservationTarget | null>(null)
  const showQueue = new URLSearchParams(location.search).get('reservation_requests') === '1'
  const [requestPage, setRequestPage] = useState(1)
  const queue = useRead(signal => ownerApi.reservationQueue(requestPage, signal), String(requestPage))
  const records = useRecords('orders', { ...Object.fromEntries(params.entries()), status, financial_attention: attention }, customerScope)
  useEffect(() => { if (location.state?.customerId) void navigate(location.pathname, { replace: true, state: null }) }, [])
  useEffect(() => setRequestPage(1), [showQueue])
  useEffect(() => {
    if (queue.data && requestPage > 1 && !queue.data.items.length) setRequestPage(requestPage - 1)
  }, [queue.data, requestPage])
  useScreenReady(showQueue ? !!queue.data && !queue.error : !!records.data && !records.error)
  return <><PageHeader eyebrow="PURCHASES & RECOVERY" title="Orders & payments" description="Inspect owned purchases and resolve issues using verified financial outcomes."><Button onClick={() => { records.refresh(); queue.refresh() }}>Refresh</Button></PageHeader><ReservationRequests read={queue} showQueue={showQueue} page={requestPage} setPage={setRequestPage} open={setSelected} />{!showQueue && <><CollectionPolicyCard /><Panel><Link className="admin-text-button" to={params.get("receipt_pending") ? "/orders" : "/orders?receipt_pending=1"}>{params.get("receipt_pending") ? "Show all orders" : "Receipt deliveries"}</Link>{customerScope && <p className="admin-notice">Viewing orders for customer {customerScope}. <button className="admin-text-button" onClick={() => { setCustomerScope(""); records.clearSearch() }}>Show all orders</button></p>}<SearchBar value={records.query} change={records.setQuery} submit={() => { setCustomerScope(""); records.search() }} placeholder="Search order number or reference"><label className="admin-filter-label">Order status<select value={status} onChange={event => { setStatus(event.target.value); records.setPage(1) }}><option value="">All orders</option>{['PENDING', 'DISPENSING', 'COMPLETED', 'CANCELLED', 'REVIEW_REQUIRED'].map(value => <option key={value}>{value}</option>)}</select></label><label className="admin-filter-label">Financial attention<select value={attention} onChange={event => { setAttention(event.target.value); records.setPage(1) }}><option value="">All financial states</option><option value="NEEDS_ATTENTION">Needs attention</option><option value="PAYMENT_UNCERTAIN">Payment uncertain</option><option value="REFUND_UNCERTAIN">Refund uncertain</option><option value="REFUND_FAILED">Refund failed</option></select></label></SearchBar><ReadState {...records} /><RecordsTable rows={records.data?.items ?? []} columns={[{ key: 'order_number', label: 'Order', render: row => <strong>{text(row.order_number)}</strong> }, { key: 'terminal', label: 'Kiosk', render: row => typeof row.terminal === 'object' && row.terminal ? text((row.terminal as AdminRecord).display_name) : text(row.terminal_serial) }, { key: 'status', label: 'Status', render: row => <Badge value={row.status} /> }, { key: 'transactions', label: 'Payment / refund', render: row => <>{rows(row.transactions).map((item, index) => <div key={index}>{String(item.operation)} <Badge value={item.status} /></div>)}</> }, { key: 'attention_reasons', label: 'Attention reason', render: row => Array.isArray(row.attention_reasons) ? row.attention_reasons.join(', ') || '—' : '—' }, { key: 'customer_payable_amount', label: 'Total', render: row => amount(row.customer_payable_amount) }, { key: 'created_at', label: 'Created', render: row => date(row.created_at) }]} open={row => setSelected({ id: rowId(row) })} rowLabel={row => text(row.order_number)} /><Pagination data={records.data} page={records.page} change={records.setPage} /></Panel></>}{selected && <OrderDetails key={selected.id} {...selected} close={() => setSelected(null)} changed={records.refresh} reservationChanged={queue.refresh} />}</>
}
function OrderDetails({ id, requestId, close, changed, reservationChanged }: ReservationTarget & { close: () => void; changed: () => void; reservationChanged: () => void }) {
  const read = useRead(signal => ownerApi.detail('orders', id, signal), id), task = useTask()
  const [choice, setChoice] = useState(''), [action, setAction] = useState<OwnerAction | null>(null), [key, setKey] = useState('')
  const pending = !!action && ['QUEUED', 'RUNNING', 'UNKNOWN'].includes(action.status)
  useEffect(() => {
    if (!pending || !action) return
    const controller = new AbortController(); let timer: ReturnType<typeof setTimeout>, stopped = false
    const poll = async () => { try { if (!document.hidden) { const next = await ownerApi.action(action.id, controller.signal); if (!stopped) { setAction(next); if (next.status === 'SUCCEEDED') { read.refresh(); changed() } } } } catch { /* Keep the authoritative last result, never invent success. */ } if (!stopped) timer = setTimeout(poll, 2500) }
    timer = setTimeout(poll, 2500); return () => { stopped = true; controller.abort(); clearTimeout(timer) }
  }, [action?.id, pending])
  const row = read.data, items = Array.isArray(row?.items) ? row.items as AdminRecord[] : [], receipt = row?.receipt as AdminRecord | null
  return <Dialog title={text(row?.order_number, 'Order details')} close={close} busy={task.busy}><ReadState {...read} />{requestId !== undefined && <ReservationReview id={requestId} changed={() => { reservationChanged(); read.refresh(); changed() }} />}{row && <><div className="admin-order-status"><span className="have-brand-feedback">{(row.status === "CANCELLED" || row.payment_status === "FAILED" || row.refund_status === "SUCCEEDED") && <SadMark size={32} title="" />}<Badge value={row.status} /></span><span>{amount(row.customer_payable_amount)}</span></div><Details record={row} fields={[{ key: 'id', label: 'Order reference' }, { key: 'customer_id', label: 'Customer reference' }, { key: 'channel', label: 'Purchase channel' }, { key: 'payment_status', label: 'Payment status' }, { key: 'refund_status', label: 'Refund status' }, { key: 'expires_at', label: 'Checkout deadline', date: true }, { key: 'created_at', label: 'Created', date: true }, { key: 'paid_at', label: 'Paid', date: true }, { key: 'collection_reserved_until', label: 'Stock reservation ends', date: true }, { key: 'collection_deadline', label: 'Collection deadline', date: true }, { key: 'email_receipt_to', label: 'Receipt email' }]} /><RecordsTable rows={items} columns={[{ key: 'name_en', label: 'Product' }, { key: 'quantity_requested', label: 'Requested' }, { key: 'quantity_dispensed', label: 'Dispensed' }, { key: 'quantity_refunded', label: 'Refunded packs' }, { key: 'dispense_status', label: 'Dispensing result' }, { key: 'line_total', label: 'Total', render: line => amount(line.line_total) }]} /><div className="admin-money-summary"><span>Verified paid <strong>{amount(row.total_paid)}</strong></span><span>Verified refunded <strong>{amount(row.total_refunded)}</strong></span>{!!row.refund_status && <span>Refund <Badge value={row.refund_status} /></span>}</div>{receipt && <p className="admin-muted">Receipt {text(receipt.receipt_number)} Â· {receipt.email_sent_at ? `Email sent ${date(receipt.email_sent_at)}` : row.email_receipt_to ? 'Delivery awaiting confirmation' : 'Printed receipt requested'}</p>}
    {rows(row.pickup_locations).length > 0 && <section aria-label="Pickup history">
      <h3>Pickup history</h3>
      <RecordsTable rows={rows(row.pickup_locations)} columns={[
        { key: 'terminal_name', label: 'Kiosk' },
        { key: 'confirmed_at', label: 'Collected', render: pickup => date(pickup.confirmed_at) },
        { key: 'pack_count', label: 'Packs' },
        { key: 'items', label: 'Stock allocations', render: pickup => <ul>{rows(pickup.items).map((line, index) =>
          <li key={index}>{text(items.find(item => item.id === line.line_id)?.name_en)}: {text(line.quantity)} (stock {text(line.stock_id)})</li>)}</ul> },
      ]} />
    </section>}
    {action && <div className={action.status === 'SUCCEEDED' ? 'admin-success' : 'admin-notice'} role="status"><strong>Action {action.status.toLowerCase()}</strong><p>Reference: {action.id}</p>{action.error && <p>{action.error}</p>}{pending && <p>Checking the existing request. No new action will be submitted automatically.</p>}</div>}
    {task.error && <p className="admin-error" role="alert">{task.error}</p>}
    {choice ? <div className="admin-confirm"><h3>{choice === 'cancel' ? 'Cancel this eligible order?' : choice === 'retry-receipt' ? 'Retry receipt delivery?' : 'Check this payment with the provider?'}</h3><p>{choice === 'cancel' ? 'The backend will verify whether cancellation is allowed. Refunds are shown as confirmed only after the provider confirms them.' : choice === 'retry-receipt' ? 'Queue delivery of the existing receipt. This does not repeat payment or dispensing.' : 'Recheck the existing provider session and financial outcome. This does not create a new checkout or charge.'}</p><div className="admin-form-actions"><Button disabled={task.busy} onClick={() => setChoice('')}>Back</Button><Button variant="primary" pending={task.busy} onClick={() => void task.run(signal => ownerApi.orderAction(id, choice, key, signal), result => { setAction(result); setChoice(''); if (result.status === 'SUCCEEDED') { read.refresh(); changed() } })}>Confirm action</Button></div></div> : <div className="admin-form-actions"><Button disabled={pending || task.busy} onClick={() => { setChoice('reconcile'); setKey(crypto.randomUUID()) }}>Check payment status</Button><Button disabled={!receipt || !row.email_receipt_to || !!receipt.email_sent_at || pending} onClick={() => { setChoice('retry-receipt'); setKey(crypto.randomUUID()) }}>Retry receipt email</Button><Button variant="danger" disabled={['COMPLETED', 'CANCELLED'].includes(String(row.status)) || pending} onClick={() => { setChoice('cancel'); setKey(crypto.randomUUID()) }}>Cancel order</Button></div>}
  </>}</Dialog>
}
