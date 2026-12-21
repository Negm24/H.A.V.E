import { useEffect, useState } from 'react'
import { SignInFeedback } from '@have/shared/brand'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslation } from '@have/shared/i18n'
import { Button } from '@have/shared/ui/controls'
import { recordFeature, useScreenReady } from '@have/shared/telemetry/react'
import { Field, FormSection } from '@have/shared/ui/forms'
import { loginSchema, type LoginData } from '../schemas'
import { useOperation } from '../hooks/useOperation'
import { useSession } from '../../../app/providers'
import { AuthLayout } from '../../../layouts/HubLayout'

export function LoginPage() {
  useScreenReady(true)
  const { t } = useTranslation('hub'), { session } = useSession(), operation = useOperation()
  const navigate = useNavigate(), location = useLocation()
  const { register, handleSubmit, resetField, setFocus, formState: { errors } } = useForm<LoginData>({ resolver: zodResolver(loginSchema), defaultValues: { phone_number: '', pin: '', remember_me: false } })
  const [rejected, setRejected] = useState(false)
  useEffect(() => { if (rejected && !operation.busy) setFocus('phone_number') }, [operation.busy, rejected, setFocus])
  return <AuthLayout pending={operation.busy} rejected={rejected} error={operation.error}>
    <FormSection title={t('signIn')} description={t('loginDescription')}>
    {location.state?.message && <p className="hub-success" role="status">{t(location.state.message)}</p>}
    <div className="hub-auth-compact-feedback"><SignInFeedback message={operation.error} rejected={rejected} announce={false} /></div>
    <form className="hub-form" onSubmit={handleSubmit(data => {
      setRejected(false)
      return operation.run(() => session.login(data), () => {
      recordFeature('login_success')
      const requested = location.state?.from
      navigate(typeof requested === 'string' && /^\/(orders|browse|checkout|prescriptions)(\/|\?|$)/.test(requested) ? requested : '/dashboard', { replace: true })
      }, failure => {
        if (failure?.status !== 401) return
        resetField('phone_number')
        resetField('pin')
        setRejected(true)
      })
    })}>
      <Field label={t('phone')} {...register('phone_number')} type="tel" readOnly={operation.busy} autoComplete="tel" dir="ltr" error={operation.fields.phone_number || (errors.phone_number && t('validation.required'))} />
      <Field label={t('pin')} {...register('pin')} type="password" readOnly={operation.busy} inputMode="numeric" autoComplete="current-password" dir="ltr" maxLength={4} error={errors.pin && t('validation.pin')} />
      <div className="hub-form-row"><label className="hub-check"><input type="checkbox" {...register('remember_me')} />{t('rememberMe')}</label><Link to="/forgot-pin">{t('forgotPin')}</Link></div>
      {operation.remaining > 0 && <p role="status">{t('resendWait', { seconds: operation.remaining })}</p>}
      <Button variant="primary" pending={operation.busy} disabled={operation.remaining > 0}>{t('signIn')}</Button>
    </form><p className="hub-form-bottom">{t('noAccount')} <Link to="/signup">{t('createAccount')}</Link></p>
    </FormSection>
  </AuthLayout>
}
