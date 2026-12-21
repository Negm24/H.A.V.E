import { useState } from 'react'
import { ApiError } from '@have/shared/api'
import { ownerApi, type CollectionPolicy } from '@have/shared/api/owner'
import { Button } from '@have/shared/ui/controls'
import { ClockIcon } from '@have/shared/ui/icons'
import { useRead, useTask } from '../../../app/hooks'
import { Dialog, Panel, ReadState } from '../../../components/ui'
import './collection-policy.css'

const hour = 3600
const day = 24 * hour
const format = new Intl.NumberFormat('en', { maximumFractionDigits: 3 })

function PolicyTimeline({ policy }: { policy: CollectionPolicy }) {
  if (!policy.enabled) return <p className="admin-policy-legacy">Customers have 24 hours from payment to collect at their chosen kiosk.</p>
  return <ol className="admin-policy-timeline">
    <li><strong>Stock held for {format.format(policy.reservation_seconds / hour)} hours</strong><span>The chosen kiosk reserves the remaining packs.</span></li>
    <li><strong>Collect within {format.format(policy.window_seconds / day)} days</strong><span>From payment. After the hold ends, pickup depends on kiosk stock.</span></li>
  </ol>
}

export function CollectionPolicyCard() {
  const read = useRead(ownerApi.collectionPolicy, 'collection-policy')
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState(false)
  return <Panel className="admin-collection-policy">
    <div className="admin-policy-heading">
      <span className="admin-policy-icon"><ClockIcon width={21} height={21} /></span>
      <div><h2>Collection policy</h2><p>Set how long customers can collect newly paid orders.</p></div>
      {read.data && <Button disabled={read.loading || !!read.error} onClick={() => { setSaved(false); setEditing(true) }}>Edit policy</Button>}
    </div>
    <ReadState {...read} />
    {read.data && <>
      <span className="admin-policy-status" data-active={read.data.enabled}>{read.data.enabled ? 'Flexible collection active' : '24-hour collection active'}</span>
      <PolicyTimeline policy={read.data} />
    </>}
    {saved && <p role="status" className="admin-success">Collection policy saved for newly paid orders.</p>}
    {editing && read.data && <PolicyEditor initial={read.data} close={() => setEditing(false)}
      reload={() => { setEditing(false); read.refresh() }}
      saved={policy => { read.replace(policy); setEditing(false); setSaved(true) }} />}
  </Panel>
}

function PolicyEditor({ initial, close, reload, saved }: {
  initial: CollectionPolicy; close: () => void; reload: () => void; saved: (policy: CollectionPolicy) => void
}) {
  const [enabled, setEnabled] = useState(initial.enabled)
  const [hold, setHold] = useState(String(initial.reservation_seconds / hour))
  const [window, setWindow] = useState(String(initial.window_seconds / day))
  const [stale, setStale] = useState(false)
  const task = useTask()
  const draft = { ...initial, enabled, reservation_seconds: Math.round(Number(hold) * hour), window_seconds: Math.round(Number(window) * day) }
  const exceedsWindow = draft.reservation_seconds > draft.window_seconds
  const valid = draft.reservation_seconds >= 1 && draft.window_seconds <= 2_147_483_647 && !exceedsWindow
  const changed = enabled !== initial.enabled || draft.reservation_seconds !== initial.reservation_seconds || draft.window_seconds !== initial.window_seconds
  return <Dialog title="Edit collection policy" close={close} busy={task.busy}>
    <form className="admin-policy-form" onSubmit={event => {
      event.preventDefault()
      if (valid && changed && !stale) void task.run(signal => ownerApi.saveCollectionPolicy(draft, signal), saved,
        failure => { if (failure instanceof ApiError && failure.status === 409) setStale(true) })
    }}>
      <label className="admin-policy-switch">
        <input type="checkbox" role="switch" checked={enabled} disabled={task.busy} onChange={event => setEnabled(event.target.checked)} />
        <span><strong>Flexible collection</strong><small>Allow pickup at any kiosk with stock, including partial pickups.</small></span>
      </label>
      <div className="admin-policy-fields">
        <label>Stock hold (hours)<input type="number" required min="0" step="any" value={hold} disabled={task.busy} onChange={event => setHold(event.target.value)} /></label>
        <label>Collection window (days)<input type="number" required min="0" step="any" value={window} disabled={task.busy} onChange={event => setWindow(event.target.value)} /></label>
      </div>
      {exceedsWindow && <p className="admin-error">The stock hold must fit within the collection window.</p>}
      {valid && <PolicyTimeline policy={draft} />}
      <p className="admin-muted">Changes apply to newly paid orders. A prescription may expire sooner. Existing orders keep their deadlines.</p>
      {task.error && <p className="admin-error" role="alert">{task.error}</p>}
      <div className="admin-form-actions">
        <Button type="button" disabled={task.busy} onClick={close}>Cancel</Button>
        {stale ? <Button type="button" onClick={reload}>Load latest policy</Button>
          : <Button variant="primary" pending={task.busy} disabled={!valid || !changed}>Save policy</Button>}
      </div>
    </form>
  </Dialog>
}
