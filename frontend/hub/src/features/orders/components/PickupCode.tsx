import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { hubPrescriptionApi, type PickupPass, type PurchaseOrder } from '@have/shared/api/purchase'
import { useTranslation } from '@have/shared/i18n'
import { Button, Alert } from '@have/shared/ui/controls'
import { ScanQrCodeIcon } from '@have/shared/ui/icons'
import { useSession } from '../../../app/providers'
import { ApiError } from '@have/shared/api'

export function PickupCode({ order, now, collectionDeadline }: { order: PurchaseOrder; now: number; collectionDeadline: number }) {
  const { t } = useTranslation('hubPurchase')
  const { session } = useSession()
  const [pass, setPass] = useState<(PickupPass & { receivedAt: number }) | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  const [regenerateAfter, setRegenerateAfter] = useState(0)
  const channel = useRef<BroadcastChannel | null>(null)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const broadcast = new BroadcastChannel(`have:pickup:${order.id}`)
    channel.current = broadcast
    broadcast.onmessage = ({ data }) => {
      if (typeof data === 'number' && Number.isFinite(data) && data <= Date.now() + 15_000) {
        setRegenerateAfter(current => Math.max(current, data))
      }
    }
    return () => { broadcast.close(); channel.current = null }
  }, [order.id])

  const seconds = pass ? Math.ceil((Date.parse(pass.expires_at) - Math.max(now, pass.receivedAt)) / 1000) : 0
  const codeVisible = pass && seconds > 0
  const packCount = order.collection_reserved_until ? order.remaining_pack_count ?? 0
    : order.items.reduce((sum, item) => sum + item.quantity_requested, 0)
  const cooldown = Math.max(regenerateAfter, Date.parse(order.pickup_regenerate_after ?? '') || 0)
  const wait = Math.max(0, Math.ceil((cooldown - now) / 1000))
  const generate = async () => {
    if (active.current || Date.now() >= collectionDeadline || Date.now() < cooldown) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError(false)
    try {
      const result = await session.authorized(token => hubPrescriptionApi.pickupPass(token, order.id, controller.signal))
      if (!controller.signal.aborted) {
        const receivedAt = Date.now()
        setPass({ ...result, receivedAt })
        const until = Date.parse(result.regenerate_after ?? '') || receivedAt + 10_000
        setRegenerateAfter(until)
        channel.current?.postMessage(until)
      }
    } catch (failure) {
      if (!controller.signal.aborted) {
        if (failure instanceof ApiError && failure.status === 429) {
          setRegenerateAfter(Date.now() + (failure.retryAfter ?? 10) * 1000)
        } else setError(true)
      }
    } finally {
      if (!controller.signal.aborted) {
        active.current = null
        setBusy(false)
      }
    }
  }

  return <section className="hub-pickup-code" aria-labelledby="hub-pickup-title">
    <div className="hub-pickup-header">
      <span className="hub-pickup-icon"><ScanQrCodeIcon /></span>
      <div>
        <h2 id="hub-pickup-title">{t('pickupTitle')}</h2>
        <p>{order.collection_reserved_until ? t('pickupAnyKiosk') : t('pickupAt', { kiosk: `\u2068${order.terminal.display_name}\u2069` })} <span className="hub-pickup-count">{t('packCount', { ns: 'prescriptions', count: packCount })}</span></p>
      </div>
      <Button variant={codeVisible ? undefined : 'primary'} pending={busy} disabled={wait > 0} onClick={() => void generate()}>
        {wait ? t('pickupCooldown', { seconds: wait }) : t(pass ? 'pickupNew' : 'pickupShow')}
      </Button>
    </div>
    {error && <Alert>{t('pickupError')}</Alert>}
    {codeVisible ? <div className="hub-pickup-pass">
      <div className="hub-pickup-qr" style={{ visibility: busy ? 'hidden' : undefined }}><QRCodeSVG value={pass.code} size={220} marginSize={4} level="M" title={t('pickupTitle')} /></div>
      <div className="hub-pickup-pass-details">
        <p role="timer" aria-live="off">{t('pickupExpires')} <bdi dir="ltr">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</bdi></p>
        <p>{t('pickupConfirm')}</p>
      </div>
    </div> : pass && <p className="hub-pickup-expired" role="status">{t('pickupExpired')}</p>}
  </section>
}
