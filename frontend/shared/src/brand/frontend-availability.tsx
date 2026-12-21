import { useEffect, useState } from 'react'
import { hasPendingWrites } from '../api/http'
import { useTranslation } from '../i18n'
import type { AppName } from './ErrorPage'

type AppMode = 'live' | 'draining' | 'maintenance'

export function goToAppHome(app: AppName, language?: string) {
  const params = new URLSearchParams()
  const simulator = new URLSearchParams(window.location.search).get('terminal')
  if (app === 'kiosk' && simulator && /^[a-f0-9]{32}$/.test(simulator)) params.set('terminal', simulator)
  if (language === 'ar' && app !== 'admin') params.set('lang', language)
  const home = app === 'advisor' ? '/advisor/' : '/'
  window.location.replace(`${home}${params.size ? `?${params}` : ''}`)
}

export function useAppMode(app: AppName) {
  const [mode, setMode] = useState<AppMode>('live')
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>, checking = false
    const read = async () => {
      if (controller.signal.aborted || document.hidden || checking) return
      checking = true
      clearTimeout(timer)
      try {
        const prefix = app === 'advisor' ? '/advisor' : ''
        const result = await fetch(`${prefix}/.well-known/have-app-status`, {
          credentials: 'omit', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]),
        })
        if (!result.ok || result.headers.get('X-Have-App-Status') !== '1') return
        const state = await result.json()
        if (state.app === app && ['live', 'draining', 'maintenance'].includes(state.mode) && !controller.signal.aborted) setMode(state.mode)
      } catch { /* An interrupted connection is not evidence of planned maintenance. */ }
      finally {
        checking = false
        if (!controller.signal.aborted) timer = setTimeout(read, 15_000 + Math.random() * 5_000)
      }
    }
    void read()
    document.addEventListener('visibilitychange', read)
    window.addEventListener('online', read)
    return () => {
      controller.abort(); clearTimeout(timer)
      document.removeEventListener('visibilitychange', read)
      window.removeEventListener('online', read)
    }
  }, [app])
  return mode
}

export function useMaintenanceRedirect(app: AppName, closed: boolean) {
  const { i18n } = useTranslation()
  useEffect(() => {
    if (!closed) return
    let timer: ReturnType<typeof setTimeout>
    const finish = () => {
      // Let the response to an already-submitted write reach its screen.
      if (hasPendingWrites()) { timer = setTimeout(finish, 250); return }
      goToAppHome(app, i18n.language)
    }
    timer = setTimeout(finish, 250)
    return () => clearTimeout(timer)
  }, [app, closed, i18n.language])
}

export function AppMaintenance({ app }: { app: 'advisor' | 'admin' }) {
  useMaintenanceRedirect(app, useAppMode(app) !== 'live')
  return null
}
