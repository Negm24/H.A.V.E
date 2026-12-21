import { useState } from 'react'
import { useTranslation } from '@have/shared/i18n'
import { Button, LanguageFlag } from '@have/shared/ui/controls'
import { KioskFrame } from '../../../layouts/KioskFrame'
import { useSession } from '../hooks/use-session'

export function LanguagePage() {
  const { t } = useTranslation('session')
  const { controller, state } = useSession()
  const [selected, setSelected] = useState<'en' | 'ar' | null>(null)
  const start = (language: 'en' | 'ar') => {
    setSelected(language)
    void controller.start(language)
  }
  return <KioskFrame title="H.A.V.E Terminal">
    <div className="language-page"><div><h1>{t('chooseLanguage', { lng: 'en' })}</h1>
      <p lang="ar" dir="rtl">{t('chooseLanguage', { lng: 'ar' })}</p></div>
      <div className="language-options">
        <Button disabled={state.busy} pending={state.busy && selected === 'en'} onClick={() => start('en')}><strong className="language-choice-title"><LanguageFlag country="US"/>English</strong><span>Continue in English</span></Button>
        <Button disabled={state.busy} pending={state.busy && selected === 'ar'} onClick={() => start('ar')} lang="ar" dir="rtl"><strong className="language-choice-title"><LanguageFlag country="EG"/>العربية</strong><span>المتابعة بالعربية</span></Button>
      </div>
    </div>
  </KioskFrame>
}
