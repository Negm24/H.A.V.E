import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from '@have/shared/i18n'
import { SettingsIcon, XIcon } from '@have/shared/ui/icons'
import '../styles/collection-settings.css'
import { useReservationRequest, ReservationRequestForm } from './ReservationRequestForm'

type Timing = { paidAt: number; reservedUntil: number; deadline: number; now: number }

export function CollectionSettings({ orderId, kiosk, heldPacks, ...timing }: Timing & { orderId: string; kiosk: string; heldPacks?: number }) {
  const { t } = useTranslation('hubPurchase')
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const animation = useRef<Animation | null>(null)
  const closing = useRef(false)
  const title = useId()
  const requests = useReservationRequest(orderId, open, heldPacks !== 0 && timing.now < timing.reservedUntil, timing.reservedUntil)
  const resetAt = requests.data?.hold_started_at
  const end = Math.max(timing.reservedUntil, Date.parse(requests.data?.reserved_until ?? '') || 0)

  function close() {
    if (closing.current) return
    closing.current = true
    const motion = animation.current
    if (!motion || motion.currentTime === 0) { setOpen(false); return }
    motion.reverse()
    void motion.finished.then(() => setOpen(false), () => {})
  }

  useLayoutEffect(() => {
    const dialog = modal.current
    const button = trigger.current
    if (!open || !dialog || !button) return
    const origin = button.getBoundingClientRect()
    dialog.showModal()
    closing.current = false
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && typeof dialog.animate === 'function') {
      const target = dialog.getBoundingClientRect()
      const x = origin.x + origin.width / 2 - target.x - target.width / 2
      const y = origin.y + origin.height / 2 - target.y - target.height / 2
      const scale = origin.width / target.width
      animation.current = dialog.animate([
        { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 0.35 },
        { transform: 'none', opacity: 1 },
      ], { duration: 340, easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'both' })
    }
    return () => {
      animation.current?.cancel()
      animation.current = null
      dialog.close()
      if (button.isConnected) button.focus({ preventScroll: true })
    }
  }, [open])

  return <>
    <button ref={trigger} type="button" className="hub-collection-settings-trigger"
      aria-label={t('collectionSettings')} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <SettingsIcon width={21} height={21} />
    </button>
    {open && <dialog className="hub-collection-settings" ref={modal} aria-labelledby={title}
      onClick={event => {
        if (event.target !== event.currentTarget) return
        const bounds = event.currentTarget.getBoundingClientRect()
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
            event.clientY < bounds.top || event.clientY > bounds.bottom) close()
      }}
      onCancel={event => { event.preventDefault(); close() }}>
      <header>
        <div><h2 id={title}>{t('collectionSettings')}</h2><p>{t('collectionSettingsIntro')}</p></div>
        <button type="button" className="hub-collection-settings-close" aria-label={t('close', { ns: 'catalogue' })}
          autoFocus onClick={close}><XIcon width={20} height={20} /></button>
      </header>
      <div className="hub-collection-rings">
        <TimeRing title={t('reservedStockTitle')} end={end} start={resetAt ? Date.parse(resetAt) : timing.paidAt} now={timing.now}
          expired={t('reservationEnded')} kind="hold" vacant={heldPacks === 0 && end === timing.reservedUntil && end > timing.now} />
        <TimeRing title={t('pickupDeadlineTitle')} end={timing.deadline} start={timing.paidAt} now={timing.now}
          expired={t('collectionWindowEnded')} kind="deadline" />
      </div>
      <ReservationRequestForm kiosk={kiosk} {...requests} />
    </dialog>}
  </>
}

function TimeRing({ title, start, end, now, expired, kind, vacant = false }: {
  title: string; start: number; end: number; now: number; expired: string; kind: 'hold' | 'deadline'; vacant?: boolean
}) {
  const { t, i18n } = useTranslation('hubPurchase')
  const remaining = vacant ? 0 : Math.max(0, end - now)
  const progress = end > start ? Math.min(100, remaining / (end - start) * 100) : 0
  const minutes = Math.ceil(remaining / 60_000)
  const number = new Intl.NumberFormat(i18n.language)
  const hours = Math.floor(remaining / 3_600_000)
  const duration = kind === 'hold'
    ? t('collectionDuration', { hours: number.format(Math.floor(minutes / 60)), minutes: number.format(minutes % 60) })
    : hours ? t('collectionDaysHours', { days: number.format(Math.floor(hours / 24)), hours: number.format(hours % 24) })
      : t('collectionLessThanHour')
  return <section className="hub-collection-ring" data-kind={kind}>
    <h3>{title}</h3>
    <div className="hub-collection-ring-face">
      <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false">
        <circle cx="50" cy="50" r="43" className="hub-collection-ring-track" />
        {progress > 0 && <circle cx="50" cy="50" r="43" pathLength="100" strokeDasharray={`${progress} 100`}
          transform="rotate(-90 50 50)" className="hub-collection-ring-value" />}
      </svg>
      <div>
        <strong className={!minutes || kind === 'deadline' && !hours ? 'hub-collection-ring-ended' : undefined}>
          {minutes ? duration : vacant ? t('reservationNoPacksHeld') : expired}
        </strong>
      </div>
    </div>
    {!vacant && <time dateTime={new Date(end).toISOString()}>
      {new Date(end).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })}
    </time>}
  </section>
}
