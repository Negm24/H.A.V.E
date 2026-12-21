import { useEffect, useState, type ReactNode } from 'react'
import '@fontsource-variable/plus-jakarta-sans'
import { AutoPharmMark, CrackedMark, HaveWordmark, LoadingMark, LogoReveal } from './Marks'
import type { Theme } from './brand'
import appIcon from './app-icon.svg?no-inline'
import { CircleAlertIcon } from '../ui/icons'
import './brand.css'

export { AutoPharmMark, AutoPharmWordmark, CrackedMark, HaveWordmark, IdleMark, SadMark, SuccessMark } from './Marks'
export { BrandErrorBoundary, ErrorPage, PageLoadFailure, errorKind } from './ErrorPage'
export { RefreshFailure } from './RefreshFailure'
export { AppMaintenance, goToAppHome, useAppMode, useMaintenanceRedirect } from './frontend-availability'
export { default as printMark } from './mark-light.svg'

export function installAppIcon() {
  const icon = document.createElement('link')
  icon.rel = 'icon'
  icon.type = 'image/svg+xml'
  icon.href = appIcon
  document.head.append(icon)
}

let entryBrandShown = false

export function AppBrand({ name, theme = 'dark', size = 40 }: {
  name: string; theme?: Theme; size?: number
}) {
  const [reveal] = useState(() => !entryBrandShown)
  useEffect(() => { entryBrandShown = true }, [])
  const wordmark = <span className="have-brand-name"><span dir="ltr"><HaveWordmark theme={theme} fontSize={22} tagline={false} /></span><small>{name}</small></span>
  return <span className="have-brand-lockup">{reveal
    ? <LogoReveal theme={theme} size={size}>{wordmark}</LogoReveal>
    : <><AutoPharmMark theme={theme} size={size} title="" />{wordmark}</>}
  </span>
}

export function BrandLoading({ children, theme, compact = false }: { children: ReactNode; theme?: Theme; compact?: boolean }) {
  return <span className={`have-brand-loading${compact ? ' have-brand-loading--compact' : ''}`} role="status">
    <LoadingIndicator size={compact ? 34 : 76} theme={theme} />
    <span className="have-feedback-sr">{children}</span>
  </span>
}

export function LoadingIndicator({ size, theme, alignWithStaticMark }: { size: number; theme?: Theme; alignWithStaticMark?: boolean }) {
  return <span className="have-loading-indicator" aria-hidden="true">
    <LoadingMark size={size} theme={theme ?? 'light'} title="" alignWithStaticMark={alignWithStaticMark} />
    {!theme && <LoadingMark size={size} theme="dark" title="" alignWithStaticMark={alignWithStaticMark} />}
  </span>
}

export function SignInFeedback({ message, rejected, announce = true, className = '' }: {
  message: string; rejected?: boolean; announce?: boolean; className?: string
}) {
  return message ? <div className={`have-sign-in-feedback ${className}`.trim()} role={announce ? 'alert' : undefined} aria-hidden={announce ? undefined : true}>
    {rejected ? <CrackedMark size={38} animated title="" /> : <CircleAlertIcon width={20} height={20} />}
    <span>{message}</span>
  </div> : null
}
