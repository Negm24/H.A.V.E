import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { terminalApi } from '@have/shared/api/terminal'
import { ApiError } from '@have/shared/api'
import { BrandLoading, ErrorPage, errorKind, useAppMode, useMaintenanceRedirect } from '@have/shared/brand'
import { useTranslation } from '@have/shared/i18n'
import { useSession } from '../hooks/use-session'

type DeviceProblem = 'maintenance' | 'link' | 'setup' | 'paused' | 'connection'
const GuestPrintOnly = createContext(false)
export const useGuestPrintOnly = () => useContext(GuestPrintOnly)

// A check never renews a customer's session. Confirmed maintenance stays in
// force until the backend reports restored service.
export function TerminalAvailability({ children }: { children: ReactNode }) {
  const [problem, setProblem] = useState<DeviceProblem | null>(null)
  const [checking, setChecking] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [continues, setContinues] = useState<boolean | null>(null)
  const [guestPrintOnly, setGuestPrintOnly] = useState(false)
  const mode = useAppMode('kiosk')
  useMaintenanceRedirect('kiosk', mode === 'maintenance' || (mode === 'draining' && continues === false))
  const { controller, state } = useSession()
  const { pathname } = useLocation()
  const { t } = useTranslation('session')

  useEffect(() => {
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout>, flight = false, reconnectPending = false
    const load = async () => {
      if (flight || abort.signal.aborted) return
      flight = true
      clearTimeout(timer)
      const heartbeat = terminalApi.heartbeat(abort.signal).catch(() => {})
      try {
        const result = await terminalApi.availability(abort.signal)
        if (!abort.signal.aborted && typeof result.maintenance === 'boolean') {
          setContinues(result.continues_during_maintenance ?? null)
          setGuestPrintOnly(result.guest_print_only_checkout === true)
          setProblem(result.maintenance ? 'maintenance' : result.is_disabled ? 'setup' : result.available === false ? 'paused' : null)
        }
      } catch (failure) {
        if (abort.signal.aborted) return
        const kind = errorKind(failure)
        const next = kind === 'link' || kind === 'setup' ? kind
          : failure instanceof ApiError && failure.status === 401 ? 'setup' : 'connection'
        setProblem(previous => previous === 'maintenance' && next === 'connection' ? previous : next)
      } finally {
        await heartbeat
        flight = false
        if (!abort.signal.aborted) {
          setChecking(false)
          if (reconnectPending) {
            reconnectPending = false
            void load()
          } else {
            timer = setTimeout(() => void load(), 15_000)
          }
        }
      }
    }
    const visible = () => { void load() }
    const reconnect = () => {
      if (flight) reconnectPending = true
      else void load()
    }
    void load()
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('focus', visible)
    window.addEventListener('online', reconnect)
    return () => {
      abort.abort()
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener('focus', visible)
      window.removeEventListener('online', reconnect)
    }
  }, [attempt, mode])

  useEffect(() => { if (problem === 'maintenance') controller.reset(false) }, [problem, controller])
  const inSession = state.phase === 'guest' || state.phase === 'customer'
  if (!problem || (problem === 'connection' && (inSession || pathname === '/payment-return'))) {
    return <GuestPrintOnly.Provider value={guestPrintOnly}>{children}</GuestPrintOnly.Provider>
  }
  return <main className="terminal-frame">
    <ErrorPage app="kiosk" kind={problem} bilingual busy={checking} recover={() => {
      setChecking(true)
      setAttempt(value => value + 1)
    }}>
      {problem === 'maintenance' && <div className="have-error-translation">
        <p lang="en" dir="ltr">{t('maintenanceOrders', { lng: 'en' })}</p>
        <p lang="ar" dir="rtl">{t('maintenanceOrders', { lng: 'ar' })}</p>
      </div>}
      {checking && <BrandLoading>{t('checkingAvailability')}</BrandLoading>}
    </ErrorPage>
  </main>
}
