import { useEffect, useId, useRef, useState } from 'react'
import { hubPurchaseApi, type HubReservationOffer } from '@have/shared/api/purchase'
import { ApiError } from '@have/shared/api'
import { useTranslation } from '@have/shared/i18n'
import { Alert, Button } from '@have/shared/ui/controls'
import { BrandLoading } from '@have/shared/brand'
import { useSession } from '../../../app/providers'

export function useReservationRequest(orderId: string, open: boolean, holding: boolean, holdEnd: number) {
  const { session } = useSession()
  const [data, setData] = useState<HubReservationOffer | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  const [pending, setPending] = useState(false)
  const [reason, setReason] = useState('')
  const submissionId = useRef('')
  const requestBeforeSubmit = useRef<number | null>(null)
  const active = useRef<AbortController | null>(null)
  const readVersion = useRef(0)
  const refresh = () => setVersion(value => value + 1)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const load = async (background = false) => {
      const versionAtStart = readVersion.current
      try {
        const result = await session.authorized(token => hubPurchaseApi.reservationRequest(token, orderId, controller.signal, background), true)
        if (controller.signal.aborted || readVersion.current !== versionAtStart) return
        setData(result)
        if (submissionId.current && result.request_id !== requestBeforeSubmit.current && !active.current) {
          submissionId.current = ''
          setReason('')
          setError('')
        } else setError(previous => previous === 'reservationCheckFailed' ? '' : previous)
        if (result.status === 'PENDING') timer = setTimeout(() => void load(true), 6000)
      } catch {
        if (!controller.signal.aborted && readVersion.current === versionAtStart) setError('reservationCheckFailed')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    setLoading(true)
    void load()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [open, session, orderId, holding, holdEnd, version])

  useEffect(() => () => active.current?.abort(), [orderId])

  async function submit() {
    if (!data?.offer || loading || active.current) return
    const controller = new AbortController()
    active.current = controller
    if (!submissionId.current) {
      submissionId.current = crypto.randomUUID()
      requestBeforeSubmit.current = data.request_id
    }
    readVersion.current++
    setPending(true)
    setError('')
    try {
      const result = await session.authorized(token => hubPurchaseApi.requestReservation(token, orderId, {
        submission_id: submissionId.current, offer: data.offer!, reason,
      }, controller.signal))
      if (controller.signal.aborted) return
      setData(result)
      setReason('')
      submissionId.current = ''
      refresh()
    } catch (failure) {
      if (controller.signal.aborted) return
      setError(failure instanceof ApiError && failure.status === 409 ? 'reservationOfferChanged' : 'reservationSubmitFailed')
      refresh()
    } finally {
      active.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }
  return { data, loading, error, pending, reason, setReason, submit, refresh }
}

export function ReservationRequestForm({ kiosk, data, loading, error, pending, reason, setReason, submit, refresh }:
  ReturnType<typeof useReservationRequest> & { kiosk: string }) {
  const { t, i18n } = useTranslation('hubPurchase')
  const reasonId = useId()
  const arabic = i18n.language.startsWith('ar')
  const count = data?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0
  const refused = data?.status === 'REFUSED'
  const waiting = data?.status === 'PENDING'
  const available = data?.availability === 'AVAILABLE'
  const canRequest = available && !waiting && !refused
  const stamp = (value: string) => new Date(value).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })
  return <section className="hub-collection-exception">
    <h3>{t(canRequest ? 'collectionExceptionTitle' : 'reservationRequestHeading')}</h3>
    {canRequest && <p>{t('collectionExceptionCopy')}</p>}
    {loading && !data && <BrandLoading compact>{t('reservationChecking')}</BrandLoading>}
    {error && <Alert>{t(error)} <Button disabled={loading || pending} onClick={refresh}>{t('refresh')}</Button></Alert>}
    {data?.status === 'APPROVED' && data.approved_until && <p className="hub-reservation-approved" role="status">
      {t('reservationApproved', { date: stamp(data.approved_until), count: data.approved_items.reduce((sum, item) => sum + item.quantity, 0) })}
    </p>}
    {refused && <p role="status">{t('reservationRefused')}</p>}
    {waiting && <p className="hub-reservation-waiting" role="status">{t('reservationWaiting')}</p>}
    {data?.availability === 'CLOSED' && <p>{t('collectionWindowEnded')}</p>}
    {data?.availability === 'AT_DEADLINE' && <p>{t('reservationAtDeadline')}</p>}
    {data?.availability === 'UNAVAILABLE' && <p>{t('reservationUnavailable', { kiosk })}</p>}
    {data && available && !refused && <div className="hub-reservation-packs">
      <strong>{kiosk}</strong>
      <ul>{data.items.map(item => <li key={item.line_id}>
        <span>{arabic ? item.name_ar || item.name_en : item.name_en}</span>
        <strong>{new Intl.NumberFormat(i18n.language).format(item.quantity)}</strong>
      </li>)}</ul>
    </div>}
    {!!data?.alternatives.length && <div className="hub-reservation-packs">
      <strong>{t('reservationOtherKiosks')}</strong>
      <ul>{data.alternatives.map(kiosk => <li key={`${kiosk.latitude},${kiosk.longitude},${kiosk.name}`}>
        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${kiosk.latitude},${kiosk.longitude}`)}`}
          target="_blank" rel="noopener noreferrer">{kiosk.name}<small>{arabic ? kiosk.address_ar : kiosk.address_en}</small></a>
        <span>{t('packCount', { ns: 'prescriptions', count: kiosk.pack_count })}</span>
      </li>)}</ul>
    </div>}
    {data && canRequest && <form className="hub-reservation-form" onSubmit={event => {
      event.preventDefault()
      void submit()
    }}>
      <label htmlFor={reasonId}>{t('reservationReason')}</label>
      <textarea id={reasonId} maxLength={500} rows={2} value={reason} disabled={pending}
        onChange={event => setReason(event.target.value)} />
      <Button type="submit" variant="primary" pending={pending} disabled={loading || pending}>
        {data.mode === 'RESERVE_AGAIN' && count < data.remaining_packs
          ? t('reservationPartial', { count, remaining: data.remaining_packs })
          : t(data.mode === 'EXTEND' ? 'reservationRequestReset' : 'reservationRequestAgain')}
      </Button>
    </form>}
  </section>
}
