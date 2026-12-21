import { Link } from 'react-router-dom'
import { Button } from '@have/shared/ui/controls'
import { ClockIcon } from '@have/shared/ui/icons'
import { ownerApi, type OwnerReservationOffer } from '@have/shared/api/owner'
import { date, useRead, useTask } from '../../../app/hooks'
import { Badge, Details, Empty, Pagination, Panel, ReadState, RecordsTable } from '../../../components/ui'
import './reservation-requests.css'

export type ReservationTarget = { id: string; requestId?: number }
type Queue = ReturnType<typeof useRead<Awaited<ReturnType<typeof ownerApi.reservationQueue>>>>

function requestType(mode: string) {
  return mode === 'EXTEND' ? 'Extend active hold' : 'Reserve available stock again'
}

export function ReservationRequests({ read, showQueue, page, setPage, open }: {
  read: Queue; showQueue: boolean; page: number; setPage: (page: number) => void; open: (target: ReservationTarget) => void
}) {
  return <Panel className="admin-reservation-queue">
    <div className="admin-reservation-banner">
      <span className="admin-reservation-icon"><ClockIcon width={24} height={24} /></span>
      <div>
        <h2>Reservation requests</h2>
        <p>Review requests to hold paid medicines for longer.</p>
      </div>
      <span className="admin-reservation-count"><strong>{read.data?.total ?? '—'}</strong> awaiting review</span>
      <Link className="admin-text-button" to={showQueue ? '/orders' : '/orders?reservation_requests=1'}>
        {showQueue ? 'View all orders' : 'Review requests'}
      </Link>
    </div>
    <ReadState {...read} />
    {showQueue && read.data && <>
      {read.data.items.length ? <RecordsTable rows={read.data.items} columns={[
        { key: 'order_number', label: 'Order', render: row => <strong>{String(row.order_number)}</strong> },
        { key: 'customer_name', label: 'Customer' },
        { key: 'kiosk', label: 'H.A.V.E kiosk' },
        { key: 'mode', label: 'Request', render: row => <Badge value={requestType(String(row.mode))} tone="neutral" /> },
        { key: 'created_at', label: 'Requested', render: row => <RequestAge timestamp={String(row.created_at)} /> },
      ]} open={row => open({ id: String(row.order_id), requestId: Number(row.id) })}
      rowLabel={row => `request for ${String(row.order_number)}`} />
      : <Empty title="No requests awaiting review">Eligible reservation requests will appear here.</Empty>}
      <Pagination data={read.data} page={page} change={setPage} />
    </>}
  </Panel>
}

function RequestAge({ timestamp }: { timestamp: string }) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(timestamp)) / 60_000))
  const age = minutes >= 1440 ? `${Math.floor(minutes / 1440)}d ago`
    : minutes >= 60 ? `${Math.floor(minutes / 60)}h ago` : minutes ? `${minutes}m ago` : 'Just now'
  return <time dateTime={timestamp} title={date(timestamp)}>{age}</time>
}

const outcomes = {
  PENDING: 'Awaiting review',
  APPROVED: 'Approved',
  REFUSED: 'Refused',
  UNAVAILABLE: 'Stock unavailable',
  CLOSED: 'Request closed',
}

export function ReservationReview({ id, changed }: { id: number; changed: () => void }) {
  const read = useRead(signal => ownerApi.reservationRequest(id, signal), String(id))
  const task = useTask()
  const result = read.data
  const apply = (data: OwnerReservationOffer) => { read.replace(data); changed() }
  const decide = (decision: 'accept' | 'refuse') => task.run(signal =>
    ownerApi.decideReservation(id, { decision, offer: result?.offer ?? '' }, signal), apply, read.refresh)

  return <section className="admin-reservation-review" aria-label="Reservation request">
    <div className="admin-reservation-review-title">
      <h3>Reservation request</h3>
      {result?.status && <Badge value={outcomes[result.status]} tone={result.status === 'PENDING' ? 'warning' : undefined} />}
    </div>
    <ReadState {...read} />
    {result && <>
      <Details record={result} fields={[
        { key: 'customer_name', label: 'Customer' }, { key: 'kiosk', label: 'H.A.V.E kiosk' },
        { key: 'reserved_until', label: 'Current reservation end', date: true },
        { key: 'deadline', label: 'Pickup deadline', date: true },
      ]} />
      {result.reason && <div className="admin-reservation-reason"><strong>Customer’s reason</strong><p dir="auto">{result.reason}</p></div>}
      <RecordsTable rows={result.requested_items.map(item => ({
        ...item,
        id: item.line_id,
        available: (result.status === 'APPROVED' ? result.approved_items : result.items)
          .find(row => row.line_id === item.line_id)?.quantity ?? 0,
      }))} columns={[
        { key: 'name_en', label: 'Medicine' },
        { key: 'quantity', label: 'Packs requested' },
        { key: 'available', label: result.status === 'APPROVED' ? 'Packs approved' : 'Packs reservable' },
      ]} />
      {result.changed && <p className="admin-notice" role="status">Pack availability changed. Review the updated quantities before deciding.</p>}
      {task.error && <p className="admin-error" role="alert">{task.error}</p>}
      {result.status === 'APPROVED' && <p className="admin-success" role="status">
        Reservation approved until {date(result.approved_until)}. The confirmation email has been queued.
      </p>}
      {result.status === 'PENDING' && <>
        {result.offer && <p><strong>{requestType(result.mode)}</strong> until approximately {date(result.proposed_until)}.</p>}
        {!result.offer && <p className="admin-notice">This request can no longer be approved. Close it to update the customer’s order.</p>}
        <div className="admin-form-actions">
          <Button variant="danger" disabled={task.busy || read.loading || !!read.error} onClick={() => void decide('refuse')}>
            {result.offer ? 'Refuse' : 'Close request'}
          </Button>
          {result.offer && <Button variant="primary" pending={task.busy} disabled={task.busy || read.loading || !!read.error}
            onClick={() => void decide('accept')}>Accept</Button>}
        </div>
      </>}
    </>}
  </section>
}
