import { useCallback, useEffect, useState } from 'react'
import { hubPurchaseApi, type PurchaseOrder } from '@have/shared/api/purchase'
import { ApiError } from '@have/shared/api'
import { errorKind } from '@have/shared/brand'
import { useSession } from '../../../app/providers'

export function useOrder(id: string, keepChecking = false) {
  const { session, customer } = useSession(), key = `${customer?.id ?? ''}/${id}`
  const [snapshot, setSnapshot] = useState<{ key: string; order: PurchaseOrder | null }>({ key, order: null })
  const [problem, setProblem] = useState<ReturnType<typeof errorKind> | null>(null), [attempt, setAttempt] = useState(0), [loading, setLoading] = useState(true)
  const [closed, setClosed] = useState(false)
  const refresh = useCallback(() => setAttempt(value => value + 1), [])
  useEffect(() => {
    const controller = new AbortController(); let timer: ReturnType<typeof setTimeout>, flight = false
    setSnapshot(previous => previous.key === key ? previous : { key, order: null }); setLoading(true)
    const load = async (background = false) => {
      if (flight || controller.signal.aborted || document.visibilityState !== 'visible') return
      flight = true; clearTimeout(timer)
      try {
        const result = await session.authorized(token => hubPurchaseApi.detail(token, id, controller.signal, background), true)
        if (!controller.signal.aborted) {
          setSnapshot({ key, order: result }); setProblem(null); setClosed(false)
          if (keepChecking || result.status === 'PENDING' || result.status === 'DISPENSING' || result.payment_state === 'CHECKING_PAYMENT') timer = setTimeout(() => void load(true), 3_000)
        }
      } catch (failure) {
        if (!controller.signal.aborted) {
          const kind = errorKind(failure)
          setClosed(failure instanceof ApiError && failure.code === 'frontend_maintenance')
          if (kind === 'denied' || kind === 'missing') setSnapshot({ key, order: null })
          setProblem(kind)
        }
      }
      finally { flight = false; if (!controller.signal.aborted) setLoading(false) }
    }
    const visible = () => { clearTimeout(timer); if (document.visibilityState === 'visible') void load(true) }
    void load(); document.addEventListener('visibilitychange', visible); window.addEventListener('focus', visible)
    return () => { controller.abort(); clearTimeout(timer); document.removeEventListener('visibilitychange', visible); window.removeEventListener('focus', visible) }
  }, [key, session, attempt, keepChecking])
  return { order: snapshot.key === key ? snapshot.order : null, problem: snapshot.key === key ? problem : null, loading, closed, setOrder: (order: PurchaseOrder) => setSnapshot({ key, order }), refresh }
}
