import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { customerApi } from '@have/shared/api/customer'
import { useTranslation } from '@have/shared/i18n'
import { Alert, Button } from '@have/shared/ui/controls'
import { ClockIcon, RefreshCwIcon, SettingsIcon, ShieldCheckIcon, UserRoundIcon } from '@have/shared/ui/icons'
import { useSession } from '../../../app/providers'
import { useOperation } from '../../auth/hooks/useOperation'
import { useCollectionSummary } from '../../orders/hooks/use-collection-summary'
import { ProfileHeroArt } from '../components/ProfileHeroArt'
import '../styles/profile.css'

const iconPaths = {
  chevron: 'm9 6 6 6-6 6',
  copy: 'M10 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zm-6 7V6a2 2 0 0 1 2-2h9',
  check: 'm5 12 4 4L19 6',
  unverified: 'M20 6v7c0 4.5-4 7-8 9-4-2-8-4.5-8-9V6l8-4zM9.5 10l5 5m0-5-5 5',
  card: 'M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18m-14 4h4',
  calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm-2 5h18M8 3v4m8-4v4',
  phone: 'M8 3H5a2 2 0 0 0-2 2c0 8.8 7.2 16 16 16a2 2 0 0 0 2-2v-3l-5-2-2 2a13 13 0 0 1-6-6l2-2z',
  email: 'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm-2 2 10 7 10-7',
  lock: 'M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2zm2 0V7a4 4 0 0 1 8 0v3',
  device: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm3 16h2',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  pin: 'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0zM14 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  bell: 'M6 9a6 6 0 0 1 12 0c0 5 2 6 2 8H4c0-2 2-3 2-8zm4 11a2 2 0 0 0 4 0',
}

function ProfileIcon({ name }: { name: keyof typeof iconPaths }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={iconPaths[name]} />
  </svg>
}

function ProfileAccountId({ id }: { id: string }) {
  const { t } = useTranslation('hub')
  const [result, setResult] = useState<'copied' | 'failed' | null>(null)
  const reset = useRef<number | undefined>(undefined)
  const attempt = useRef(0)
  useEffect(() => () => {
    attempt.current += 1
    window.clearTimeout(reset.current)
  }, [])

  async function copyId() {
    const request = ++attempt.current
    window.clearTimeout(reset.current)
    try {
      await navigator.clipboard.writeText(id)
      if (request !== attempt.current) return
      setResult('copied')
      reset.current = window.setTimeout(() => setResult(null), 2200)
    } catch {
      if (request === attempt.current) setResult('failed')
    }
  }

  return <>
    <button type="button" className="hub-profile-id" onClick={() => void copyId()} aria-label={t('profile.copyAccountId')}>
      <span className="hub-profile-id-label">{t('accountId')}</span>
      <bdi>{id}</bdi>
      <ProfileIcon name={result === 'copied' ? 'check' : 'copy'} />
    </button>
    <span role="status" className={result === 'failed' ? 'hub-profile-copy-error' : 'have-feedback-sr'}>
      {result === 'copied' ? t('profile.accountIdCopied') : result === 'failed' ? t('profile.copyFailed') : ''}
    </span>
  </>
}

function ProfileAccordion({ title, subtitle, icon, children }: {
  title: string; subtitle: string; icon: ReactNode; children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  return <section className="hub-profile-panel hub-profile-accordion">
    <button type="button" className="hub-profile-accordion-trigger" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
      <span className="hub-profile-icon">{icon}</span>
      <span><strong>{title}</strong><small>{subtitle}</small></span>
      <span className="hub-profile-chevron"><ProfileIcon name="chevron" /></span>
    </button>
    <div id={panelId} className="hub-profile-accordion-body" inert={!open}>
      <div className="hub-profile-accordion-clip">
        {children && <div className="hub-profile-options">{children}</div>}
      </div>
    </div>
  </section>
}

function ProfileOption({ icon, title, description, children }: {
  icon: keyof typeof iconPaths; title: string; description: string; children: ReactNode
}) {
  return <div className="hub-profile-option">
    <span className="hub-profile-icon"><ProfileIcon name={icon} /></span>
    <div><strong>{title}</strong><small>{description}</small></div>
    <div className="hub-profile-option-control">{children}</div>
  </div>
}

function localizedBirthday(value: string, language: string) {
  const [day, month, year] = value.split('-')
  const date = new Date(`${year}-${month}-${day}T00:00:00Z`)
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(language, {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  }).format(date)
}

export function ProfilePage() {
  const { t, i18n } = useTranslation('hub')
  const { customer, session } = useSession()
  const operation = useOperation()
  const { summary } = useCollectionSummary()
  const count = summary?.attention_count ?? (summary?.awaiting_collection_count ?? 0) + (summary?.awaiting_payment_count ?? 0)
  const refresh = () => operation.run(signal => session.authorized(token => customerApi.me(token, signal), true), result => session.setCustomer(result))
  // Reads may refresh and retry once; profile never changes the session's lifetime.
  useEffect(() => { void refresh() }, [])

  const name = customer ? `${customer.first_name} ${customer.last_name}` : ''
  const initials = customer ? [customer.first_name, customer.last_name].map(part => Array.from(part.trim())[0] ?? '').join('').toUpperCase() : ''
  const personalDetails = customer ? [
    { label: t('profile.fullName'), value: name, icon: <UserRoundIcon /> },
    { label: t('dob'), value: localizedBirthday(customer.date_of_birth, i18n.language), icon: <ProfileIcon name="calendar" /> },
    { label: t('phone'), value: customer.phone_number, icon: <ProfileIcon name="phone" />, verified: !!customer.phone_verified_at },
    { label: t('email'), value: customer.email, icon: <ProfileIcon name="email" />, verified: !!customer.email_verified_at },
  ] : []

  return <div className="hub-profile">
    <Link className="hub-profile-back" to="/dashboard">
      <span className="hub-profile-chevron"><ProfileIcon name="chevron" /></span>{t('backHome')}
    </Link>

    <section className="hub-profile-hero" aria-labelledby="hub-profile-title">
      <ProfileHeroArt />
      {customer && <span className="hub-profile-avatar" aria-hidden="true">{initials || <UserRoundIcon />}</span>}
      <div className="hub-profile-identity">
        {customer && <p>{t('myProfile')}</p>}
        <h1 id="hub-profile-title">{customer ? <bdi>{name}</bdi> : t('myProfile')}</h1>
        {customer && <ProfileAccountId key={customer.id} id={customer.id} />}
      </div>
    </section>

    <section aria-labelledby="hub-profile-actions">
      <h2 id="hub-profile-actions">{t('profile.quickActions')}</h2>
      <div className="hub-profile-quick-actions">
        <Link to="/orders">
          <span className="hub-profile-icon"><ClockIcon /></span>
          <span className="hub-profile-action-title">
            {t('orderHistory')}{count > 0 && <span className="hub-order-count">{count}</span>}
          </span>
          <span className="hub-profile-chevron"><ProfileIcon name="chevron" /></span>
        </Link>
        <Link to="/payment-methods">
          <span className="hub-profile-icon"><ProfileIcon name="card" /></span>
          <span className="hub-profile-action-title">{t('profile.paymentMethods')}</span>
          <span className="hub-profile-chevron"><ProfileIcon name="chevron" /></span>
        </Link>
      </div>
    </section>

    <section className="hub-profile-panel hub-profile-personal" aria-labelledby="hub-profile-details">
      <div className="hub-profile-section-heading">
        <h2 id="hub-profile-details">{t('profile.personalDetails')}</h2>
        <Button type="button" pending={operation.busy} disabled={operation.remaining > 0} onClick={() => void refresh()} aria-label={t('refreshProfile')}>
          <RefreshCwIcon />{t('refresh', { ns: 'hubPurchase' })}
        </Button>
      </div>
      {operation.error && <Alert>{operation.error}</Alert>}
      <dl className="hub-profile-fields">
        {personalDetails.map(({ label, value, icon, verified }) => <div key={label}>
          <dt>
            <span className="hub-profile-icon">{icon}</span>{label}
            {verified !== undefined && <span className={`hub-profile-verification ${verified ? 'is-verified' : 'is-unverified'}`}
              role="img" aria-label={t(verified ? 'profile.verified' : 'profile.notVerified')}>
              {verified ? <ShieldCheckIcon /> : <ProfileIcon name="unverified" />}
            </span>}
          </dt>
          <dd><bdi>{value}</bdi></dd>
        </div>)}
      </dl>
    </section>

    <ProfileAccordion title={t('profile.security')} subtitle={t('profile.securitySummary')} icon={<ProfileIcon name="lock" />}>
      <ProfileOption icon="lock" title={t('profile.changePin')} description={t('profile.changePinDescription')}>
        <Button type="button" disabled>{t('profile.change')}</Button>
      </ProfileOption>
      <ProfileOption icon="device" title={t('profile.devices')} description={t('profile.devicesDescription')}>
        <Button type="button" disabled>{t('profile.view')}</Button>
      </ProfileOption>
    </ProfileAccordion>

    <ProfileAccordion title={t('profile.settings')} subtitle={t('profile.settingsSummary')} icon={<SettingsIcon />}>
      <ProfileOption icon="sun" title={t('profile.appearance')} description={t('profile.appearanceDescription')}>
        <div className="hub-profile-theme" role="group" aria-label={t('profile.appearance')}>
          <button type="button" disabled>{t('profile.light')}</button>
          <button type="button" disabled>{t('profile.dark')}</button>
          <button type="button" disabled>{t('profile.system')}</button>
        </div>
      </ProfileOption>
      <ProfileOption icon="pin" title={t('profile.preferredKiosk')} description={t('profile.preferredKioskDescription')}>
        <select disabled aria-label={t('profile.preferredKiosk')}><option>{t('profile.selectKiosk')}</option></select>
      </ProfileOption>
      <ProfileOption icon="bell" title={t('profile.reminders')} description={t('profile.remindersDescription')}>
        <button type="button" className="hub-profile-switch" role="switch" aria-checked={false} disabled aria-label={t('profile.reminders')} />
      </ProfileOption>
    </ProfileAccordion>

    <ProfileAccordion title={t('profile.privacy')} subtitle={t('profile.privacySummary')} icon={<ShieldCheckIcon />} />
  </div>
}
