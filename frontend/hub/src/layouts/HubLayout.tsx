import { AppBrand, AutoPharmMark, BrandLoading, CrackedMark, LoadingIndicator, SignInFeedback, useAppMode, useMaintenanceRedirect } from '@have/shared/brand'
import type { CSSProperties, ReactNode } from 'react'
import { Link, Outlet, useLocation } from 'react-router-dom'
import { useTranslation } from '@have/shared/i18n'
import { Alert, Button, LanguageFlag } from '@have/shared/ui/controls'
import { useSession } from '../app/providers'
import { HubCartButton, HubCartModal } from '../features/cart/components/HubCart'

export function HubLayout() {
  const { t, i18n } = useTranslation('hub'), { status, logout, notice, dismissNotice } = useSession()
  const mode = useAppMode('hub')
  const { pathname, state } = useLocation()
  const flowPath = pathname === '/login' && typeof state?.from === 'string' ? state.from.split('?')[0] : pathname
  const continuing = /^\/orders(?:\/[0-9a-f-]{36})?\/?$/.test(flowPath)
  useMaintenanceRedirect('hub', mode === 'maintenance' || (mode === 'draining' && !continuing))
  const layoutClass = pathname === '/payment-methods' ? 'hub-app hub-app--payment-methods' : 'hub-app'
  return <div className={layoutClass}><header className="hub-header"><Link to="/" className="hub-brand" aria-label="H.A.V.E Hub"><AppBrand name="Hub" /></Link><div className="hub-header-actions"><Button lang={i18n.language === 'ar' ? 'en' : 'ar'} onClick={() => void i18n.changeLanguage(i18n.language === 'ar' ? 'en' : 'ar')}><LanguageFlag country={i18n.language==='ar'?'US':'EG'}/>{i18n.language === 'ar' ? 'English' : 'العربية'}</Button>{status === 'authenticated' && <><HubCartButton /><Button onClick={() => void logout()}>{t('signOut')}</Button></>}</div></header>
    <main className="hub-content">{notice && <Alert><div className="hub-session-notice"><span>{t(notice)}</span>{notice === 'restoreFailed' && <button type="button" className="hub-notice-close" onClick={dismissNotice} aria-label={t('dismissNotice')}><span aria-hidden="true">×</span></button>}</div></Alert>}{status === 'loading' ? <BrandLoading>{t('loading')}</BrandLoading> : <Outlet context={mode} />}</main><footer className="hub-footer">H.A.V.E · {t('brandCaption')}</footer>{status === 'authenticated' && <HubCartModal />}</div>
}

export function AuthLayout({ children, pending = false, error = '', rejected = false }: {
  children?: ReactNode; pending?: boolean; error?: string; rejected?: boolean
}) {
  const { t } = useTranslation('hub')
  const description = t('welcomeDescription')
  return <div className="hub-auth-layout">
    <aside className="hub-intro">
      <span className="hub-eyebrow">HEALTH ACCESS & VENDING EVERYWHERE</span>
      <h2>{t('welcomeTitle')}</h2>
      <div className="hub-intro-description">
        <p className={rejected ? 'hub-intro-falling' : error ? 'hub-intro-replaced' : undefined} aria-hidden={error ? true : undefined}>
          {rejected ? description.split(/(\s+)/).map((part, index) => index % 2 === 0
            ? <span key={index} style={{ '--fall-angle': `${(index * 17 % 35) - 17}deg`, '--fall-delay': `${index * 4}ms` } as CSSProperties}>{part}</span>
            : part) : description}
        </p>
        <SignInFeedback message={error} announce={false} className={`hub-intro-response${rejected ? ' is-rejected' : ''}`} />
      </div>
      <div className="hub-intro-mark">{pending ? <LoadingIndicator theme="dark" size={120} alignWithStaticMark />
        : rejected ? <CrackedMark theme="dark" size={120} animated alignWithStaticMark title="" />
        : <AutoPharmMark theme="dark" size={120} title="" />}</div>
    </aside>
    <div className="hub-auth-content">
      {error && <div className="have-feedback-sr" role="alert">{error}</div>}
      {children ?? <Outlet />}
    </div>
  </div>
}
