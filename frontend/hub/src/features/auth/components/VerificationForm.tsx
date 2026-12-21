import { useEffect, useState } from 'react'
import { useTranslation } from '@have/shared/i18n'
import { Button } from '@have/shared/ui/controls'
import { Field } from '@have/shared/ui/forms'
import { useCountdown } from '../hooks/useOperation'
import { latinDigits } from '@have/shared/auth/input'

export function VerificationForm({ deadline, resendAt, busy, blocked = false, onVerify, onResend }: {
  deadline: number; resendAt: number; busy: boolean; blocked?: boolean; onVerify: (code: string) => void; onResend: () => void
}) {
  const { t } = useTranslation('hub'), [code, setCode] = useState('')
  const [action, setAction] = useState<'verify' | 'resend'>('verify')
  const expires = useCountdown(deadline), resend = useCountdown(resendAt)
  useEffect(() => { if (!expires) setCode('') }, [expires === 0])
  return <form className="hub-form" onSubmit={event => {
    event.preventDefault()
    if (busy || blocked || !/^\d{6}$/.test(code) || !expires) return
    setAction('verify')
    onVerify(code)
  }}>
    <Field label={t('code')} value={code} onChange={event => setCode(latinDigits(event.target.value).replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" dir="ltr" maxLength={6} required />
    <p className="hub-muted" role="status">{expires ? t('expires', { seconds: expires }) : t('expired')}</p>
    <Button variant="primary" pending={busy && action === 'verify'} disabled={busy || blocked || !expires || code.length !== 6}>{t('verify')}</Button>
    <Button type="button" pending={busy && action === 'resend'} disabled={busy || blocked || resend > 0} onClick={() => { setAction('resend'); onResend() }}>{resend ? t('resendWait', { seconds: resend }) : t('resend')}</Button>
  </form>
}
