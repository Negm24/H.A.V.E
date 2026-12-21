import { AppBrand, IdleMark } from '@have/shared/brand'
import { useTranslation } from '@have/shared/i18n'
import { Button } from '@have/shared/ui/controls'
import { useScreenReady } from '@have/shared/telemetry/react'
import { useSession } from '../hooks/use-session'
import { ExpressPickup } from '../../orders/components/ExpressPickup'

export function AttractPage() {
  useScreenReady(true)
  const { t } = useTranslation('session')
  const { controller } = useSession()
  return <main className="terminal-attract">
    <div className="attract-primary">
      <div className="attract-brand"><AppBrand name="Terminal" size={46} /></div>
      <div><h1>{t('attractTitle', { lng: 'en' })}</h1>
        <p lang="ar" dir="rtl">{t('attractTitle', { lng: 'ar' })}</p>
        <div className="attract-rule" />
        <p className="attract-subtitle">Health Access &amp; Vending Everywhere</p>
      </div>
      <Button className="id-cta" variant="primary" onClick={controller.chooseLanguage}>{t('start', { lng: 'en' })} <span lang="ar" dir="rtl">{t('start', { lng: 'ar' })}</span></Button>
      <ExpressPickup />
    </div>
    <aside className="attract-aside"><IdleMark size={236} title="" />
      <p>{t('attractNote', { lng: 'en' })}</p><p lang="ar" dir="rtl">{t('attractNote', { lng: 'ar' })}</p>
    </aside>
  </main>
}
