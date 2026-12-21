import { useEffect, useRef, useState } from 'react'
import { hubPurchaseApi, type HubOrderHistory, type HubOrderHistoryView } from '@have/shared/api/purchase'
import { ApiError } from '@have/shared/api'
import { useSession } from '../../../app/providers'

export function useOrderHistory(view: HubOrderHistoryView, page: number) {
  const { session, customer } = useSession()
  const key = `${customer?.id ?? ''}:${view}:${page}`
  const [snapshot, setSnapshot] = useState({ key: '', data: null as HubOrderHistory | null, loading: true, failed: false, closed: false })
  const read = useRef<() => Promise<void>>(async () => {})
  useEffect(() => {
    const controller = new AbortController()
    let flight: Promise<void> | null = null
    setSnapshot({ key, data: null, loading: true, failed: false, closed: false })
    const load = (background = false): Promise<void> => {
      if (controller.signal.aborted || document.visibilityState !== 'visible') return Promise.resolve()
      if (flight) return flight
      if (!background) setSnapshot(current => ({ ...current, loading: true }))
      const request = session.authorized(token => hubPurchaseApi.history(token, view, page, controller.signal, background), true)
        .then(data => { if (!controller.signal.aborted) setSnapshot({ key, data, loading: false, failed: false, closed: false }) })
        .catch(failure => { if (!controller.signal.aborted) setSnapshot(current => ({ ...current, loading: false, failed: true, closed: failure instanceof ApiError && failure.code === 'frontend_maintenance' })) })
        .finally(() => { if (flight === request) flight = null })
      flight = request
      return request
    }
    const visible = () => { if (document.visibilityState === 'visible') void load(true) }
    read.current = load; void load(); window.addEventListener('focus', visible); document.addEventListener('visibilitychange', visible)
    return () => { controller.abort(); window.removeEventListener('focus', visible); document.removeEventListener('visibilitychange', visible) }
  }, [session, key, page, view])
  const current = snapshot.key === key
  const data = current ? snapshot.data : null
  return { orders: data?.results ?? [], next: data?.next ?? null, hasSnapshot: data !== null,
    loading: !current || snapshot.loading, failed: current && snapshot.failed, closed: current && snapshot.closed,
    refresh: () => read.current() }
}
