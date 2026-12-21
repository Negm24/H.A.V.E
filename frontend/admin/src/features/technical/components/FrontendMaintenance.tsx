import { useState } from 'react'
import { Button } from '@have/shared/ui/controls'
import { ownerApi, type FrontendMaintenance as Frontend } from '@have/shared/api/owner'
import { date, useRead, useTask } from '../../../app/hooks'
import { Badge, Dialog, Panel, ReadState } from '../../../components/ui'

const names = { hub: 'Hub', kiosk: 'Terminal', advisor: 'Advisor', admin: 'Admin' }
const descriptions = {
  hub: 'Customers with an existing checkout can finish within its original payment deadline. New checkouts pause immediately.',
  kiosk: 'Idle kiosks close first. Active visits, payment extensions and authorized collections can finish within their existing limits.',
  advisor: 'Submitted work can finish. Complete and save any open forms before starting maintenance.',
  admin: 'Submitted work can finish. To reopen Admin, restore it from the host with docker compose exec backend python manage.py restore_frontend admin.',
}

export function FrontendMaintenance() {
  const read = useRead(signal => ownerApi.frontendMaintenance(signal), 'frontend-maintenance', 5000)
  const task = useTask()
  const [selected, setSelected] = useState<Frontend | null>(null)
  const starting = selected?.mode === 'live'
  return <Panel title="Frontend maintenance" description="Pause access to an app while it is being updated.">
    <ReadState {...read} />
    {read.data && <div className="admin-table-scroll"><table className="admin-table">
      <thead><tr><th scope="col">App</th><th scope="col">Access</th><th scope="col">Status changed</th><th scope="col">Action</th></tr></thead>
      <tbody>{read.data.map(row => <tr key={row.app}>
        <th scope="row">{names[row.app]}</th>
        <td data-label="Access"><Badge value={row.mode === 'live' ? 'Live' : row.mode === 'draining' ? 'Finishing active sessions' : 'In maintenance'} tone={row.mode === 'live' ? 'positive' : 'warning'} />
          {row.mode === 'draining' && (row.app === 'hub' || row.app === 'kiosk') && <p className="admin-muted">{row.active_flows === null ? 'Waiting to verify active sessions' : `${row.active_flows} ${row.app === 'kiosk' ? 'kiosks busy' : 'checkouts finishing'}`}</p>}
        </td>
        <td data-label="Status changed">{date(row.updated_at)}</td>
        <td data-label="Action"><Button aria-label={`${row.mode === 'live' ? 'Start maintenance for' : row.mode === 'draining' ? 'Cancel maintenance for' : 'Restore'} ${names[row.app]}`}
          disabled={!!read.error || row.app === 'admin' && row.mode !== 'live'}
          onClick={() => { task.setError(''); setSelected(row) }}>{row.mode === 'live' ? 'Start maintenance' : row.mode === 'draining' ? 'Cancel drain' : 'Restore access'}</Button></td>
      </tr>)}</tbody>
    </table></div>}
    {selected && <Dialog title={`${starting ? 'Start maintenance for' : selected.mode === 'draining' ? 'Cancel the drain for' : 'Restore access to'} ${names[selected.app]}?`}
      close={() => setSelected(null)} busy={task.busy}>
      <p>{starting ? descriptions[selected.app] : 'Access will reopen once the frontend passes its availability check.'}</p>
      {task.error && <p className="admin-error" role="alert">{task.error}</p>}
      <div className="admin-form-actions">
        <Button disabled={task.busy} onClick={() => setSelected(null)}>Back</Button>
        <Button variant={starting ? 'danger' : 'primary'} pending={task.busy} onClick={() => void task.run(
          signal => ownerApi.setFrontendMaintenance(selected.app, starting, signal),
          result => { read.replace(previous => previous?.map(row => row.app === result.app ? result : row) ?? null); setSelected(null); read.refresh() },
        )}>{starting ? 'Start maintenance' : selected.mode === 'draining' ? 'Cancel drain' : 'Restore access'}</Button>
      </div>
    </Dialog>}
  </Panel>
}
