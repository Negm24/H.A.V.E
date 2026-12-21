import { useEffect, useState } from 'react'
import { BrandLoading, SignInFeedback } from '@have/shared/brand'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from '@have/shared/i18n'
import { Button } from '@have/shared/ui/controls'
import { KioskFrame } from '../../../layouts/KioskFrame'
import { useSession } from '../../session/hooks/use-session'
import { NumericKeypad } from '../components/NumericKeypad'
import { latinDigits, loginSchema, type LoginFields } from '../schemas'

export function PinLoginPage() {
  const { t } = useTranslation('auth')
  const { t: sessionText } = useTranslation('session')
  const navigate = useNavigate()
  const { controller, state } = useSession()
  const pickupPhone = controller.getPinPhone().replace(/^\+20/, '0')
  useEffect(() => {controller.clearPinPhone()},[controller])
  const [field, setField] = useState<'phone' | 'pin'>('phone')
  const { register, watch, setValue, getValues, trigger, setFocus, formState: { errors } } = useForm<LoginFields>({
    resolver: zodResolver(loginSchema), defaultValues: { phone: pickupPhone, pin: '' },
  })
  const pin = watch('pin')
  const disabled = state.busy || Date.now() < state.retryUntil
  const rejected = state.error === 'credentials'
  const waiting = Math.max(0, Math.ceil((state.retryUntil - Date.now()) / 1000))
  useEffect(() => {
    if (rejected && !state.busy && field === 'phone') setFocus('phone')
  }, [field, rejected, setFocus, state.busy])
  const signIn = async (value: string) => {
    if (!loginSchema.shape.pin.safeParse(value).success) return
    await controller.login(getValues('phone'), value)
    if (controller.getSnapshot().error === 'credentials') {
      setValue('phone', '')
      setValue('pin', '')
      setField('phone')
    }
  }
  const updatePin = (value: string) => {
    setValue('pin', value)
    void signIn(value)
  }
  const key = (value: string) => {
    const old = getValues(field)
    const next = value === 'clear' ? '' : value === 'backspace' ? old.slice(0, -1) : old + value
    if (field === 'pin') {
      if (next.length <= 4) updatePin(next)
    } else if (next.length <= 11) setValue('phone', next)
  }
  return <KioskFrame title={t('title')} back="/guest" inlineSessionFeedback>
    <form className="pin-page" onSubmit={async event => {
      event.preventDefault()
      if (field === 'phone' && !disabled && await trigger('phone')) { controller.clearError(); setField('pin') }
    }} autoComplete="off">
      <div className="pin-fields"><h1>{t(field === 'phone' ? 'phone' : 'enterPin')}</h1>
        <SignInFeedback rejected={rejected} message={state.error ? sessionText(`errors.${state.error}`) : ''} />
        {waiting > 0 && <p className="small-note" role="status">{sessionText('retryIn', { count: waiting })}</p>}
        {field === 'phone' ? <><label>{t('phone')}<input {...register('phone')} dir="ltr" type="tel" inputMode="none" maxLength={13} placeholder="01012345678"
          disabled={disabled} onChange={event => setValue('phone', latinDigits(event.target.value))} /></label>
          {errors.phone && <span className="field-error" role="alert">{t(errors.phone.message || 'phoneInvalid')}</span>}</>
        : <><p><bdi>{getValues('phone')}</bdi></p><label>{t('pin')}<div className="pin-entry">
          <input {...register('pin')} className="pin-native" dir="ltr" type="password" inputMode="none" maxLength={4} autoFocus
            disabled={disabled} onChange={event => updatePin(latinDigits(event.target.value))} />
          <div className="pin-boxes" dir="ltr" aria-hidden="true">{[0,1,2,3].map(index => <span key={index}>{pin[index] ? '•' : ''}</span>)}</div>
        </div></label></>}
        <div className="pin-actions">{field === 'phone'
          ? <Button type="submit" variant="primary" disabled={disabled}>{t('enterPin')}</Button>
          : <>
            <Button type="button" onClick={() => { setValue('pin', ''); controller.clearError(); setField('phone') }} disabled={disabled}>{t('changePhone')}</Button>
            {state.busy && <BrandLoading compact>{t('signingIn')}</BrandLoading>}
            {state.error && !rejected && !state.busy && pin.length === 4 &&
              <Button type="button" onClick={() => void signIn(pin)} disabled={disabled}>{t('retrySignIn')}</Button>}
          </>}</div>
        {field === 'phone' && <Button type="button" disabled={disabled} onClick={() => { controller.clearError(); navigate('/auth/qr') }}>{t('qrAlternative')}</Button>}
        <p className="small-note">{t('hubHelp')}</p>
      </div>
      <div className="keypad-panel"><p>{t(field === 'phone' ? 'phone' : 'pin')}</p><NumericKeypad disabled={disabled} onKey={key} /></div>
    </form>
  </KioskFrame>
}
