import { AppBrand } from '@have/shared/brand'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from '@have/shared/i18n'
import { useNavigate } from 'react-router-dom'
import { Alert, Button, Dialog } from '@have/shared/ui/controls'
import { useSession } from '../features/session/hooks/use-session'

export function KioskFrame({ title, back, children, onReset, onInteraction, inlineSessionFeedback = false }: { title?: string; back?: string; children: ReactNode; onReset?: () => void; onInteraction?: () => void; inlineSessionFeedback?: boolean }) {
  const { t } = useTranslation('session')
  const { controller, state } = useSession()
  const navigate = useNavigate()
  const warning = !controller.isPayment() && state.remaining > 0 && state.remaining <= 30 && (state.phase === 'guest' || state.phase === 'customer')
  const continueButton = useRef<HTMLButtonElement>(null)
  const [continuing, setContinuing] = useState(false)
  useEffect(() => { if (warning) continueButton.current?.focus() }, [warning])
  const waiting = Math.max(0, Math.ceil((state.retryUntil - Date.now()) / 1000))
  return <main className="terminal-frame" onPointerDown={() => { controller.interact(); onInteraction?.() }} onKeyDown={() => { controller.interact(); onInteraction?.() }}>
    <header className={title ? 'terminal-header' : 'terminal-header terminal-header-brand-only'}>
      {back && <Button onClick={() => { controller.clearError(); navigate(back) }}>{t('back')}</Button>}
      {title && <span>{title}</span>}
      <div className={title ? 'terminal-brand' : undefined}><AppBrand name="Terminal" size={36} /></div>
    </header>
    <section className="terminal-content">
      {!inlineSessionFeedback && state.error && <Alert>{t(`errors.${state.error}`)}{waiting > 0 && <> {t('retryIn', { count: waiting })}</>}</Alert>}
      {children}
    </section>
    <footer className="terminal-footer"><span>{t('footer')}</span>
      <Button variant="danger" onClick={() => onReset ? onReset() : controller.reset()}>{t('startOver')}</Button>
    </footer>
    {warning && <Dialog title={t('warningTitle')}><p>{t('warningBody')}</p>
      <Button ref={continueButton} variant="primary" pending={continuing} disabled={state.busy} onClick={() => { setContinuing(true); void controller.continueSession().finally(() => setContinuing(false)) }}>{t('continue')}</Button>
      <Button onClick={() => controller.reset()}>{t('end')}</Button>
    </Dialog>}
  </main>
}
