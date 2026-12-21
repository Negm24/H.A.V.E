import { Component, useEffect, useRef, type ReactNode } from 'react'
import { useTranslation } from '../i18n'
import { ApiError } from '../api/http'
import { CrackedMark, SadMark } from './Marks'
import { goToAppHome } from './frontend-availability'
import messages from './errors.json'
import './error-page.css'

type ErrorKind = 'missing' | 'link' | 'setup' | 'paused' | 'maintenance' | 'connection' | 'denied' | 'unexpected'
export type AppName = 'hub' | 'advisor' | 'admin' | 'kiosk'
type Action = 'checkLink' | 'check' | 'maintenanceCheck' | 'retry' | 'reload' | 'workspace' | 'home'

export function errorKind(failure: unknown): ErrorKind {
  if (failure instanceof ApiError) {
    if (failure.code === 'terminal_link_unknown') return 'link'
    if (failure.code === 'terminal_setup_required') return 'setup'
  }
  const status = failure && typeof failure === 'object' && 'status' in failure ? failure.status : undefined
  if (status === 404) return 'missing'
  if (status === 403) return 'denied'
  if (status === 0 || status === 502 || status === 503 || status === 504) return 'connection'
  return 'unexpected'
}

const defaultActions: Record<ErrorKind, Action | null> = {
  missing: null, link: 'checkLink', setup: 'check', paused: 'check', maintenance: 'maintenanceCheck',
  connection: 'retry', denied: 'workspace', unexpected: 'reload',
}

export function ErrorPage({ app, kind, recover, busy, bilingual, children, action: override }: {
  app: AppName; kind: ErrorKind; recover: () => void; busy?: boolean; bilingual?: boolean; children?: ReactNode; action?: Action
}) {
  const { i18n } = useTranslation()
  const language = app !== 'admin' && i18n.language === 'ar' ? 'ar' : 'en'
  const copy = messages[language]
  const [title, description] = copy[kind]
  const action = override ?? defaultActions[kind] ?? app
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus({ preventScroll: true }) }, [kind])
  const otherLanguage = language === 'ar' ? 'en' : 'ar'
  const other = messages[otherLanguage]
  const code = kind === 'missing' ? '404' : kind === 'denied' ? '403' : null
  const maintenanceMark = app === 'kiosk' && kind === 'maintenance'
  const mark = (theme: 'light' | 'dark') => maintenanceMark
    ? <SadMark title="" theme={theme} size={142} />
    : <CrackedMark title="" animated theme={theme} size={142} />

  return <div className="have-error-page" data-product={app}>
    <section className="have-error-card">
      <div className="have-error-art" aria-hidden="true">
        <span className="have-error-mark">{mark('light')}</span>
        <span className="have-error-mark have-error-mark-dark">{mark('dark')}</span>
      </div>
      {code && <span className="have-error-code" dir="ltr">{code}</span>}
      <h1 tabIndex={-1} ref={heading}>{title}</h1>
      <p>{override === 'home' && (kind === 'connection' || kind === 'unexpected') ? copy.homeHelp : description}</p>
      {bilingual && <div className="have-error-translation" lang={otherLanguage} dir={otherLanguage === 'ar' ? 'rtl' : 'ltr'}>
        <strong>{other[kind][0]}</strong><p>{other[kind][1]}</p>
      </div>}
      {children}
      <button className="have-error-action" type="button" aria-disabled={busy || undefined} onClick={() => { if (!busy) recover() }}>
        {copy[action]}{bilingual && <> · <span lang={otherLanguage}>{other[action]}</span></>}
      </button>
    </section>
  </div>
}

export class BrandErrorBoundary extends Component<{ app: AppName; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    return this.state.failed
      ? <PageLoadFailure app={this.props.app} kind="unexpected" />
      : this.props.children
  }
}

export function PageLoadFailure({ app, kind = 'connection', home }: {
  app: AppName; kind?: ErrorKind; home?: () => void
}) {
  const path = window.location.pathname
  const alreadyHome = path === '/' || app === 'advisor' && /^\/advisor\/?$/.test(path)
    || app === 'admin' && path === '/overview' || app === 'hub' && path === '/dashboard'
  return <ErrorPage app={app} kind={kind} action={alreadyHome && !home ? 'retry' : 'home'}
    recover={home ?? (() => alreadyHome ? window.location.reload() : goToAppHome(app))} />
}
