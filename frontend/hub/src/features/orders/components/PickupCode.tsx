import { useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { hubPrescriptionApi, type PickupPass, type PurchaseOrder } from '@have/shared/api/purchase'
import { useTranslation } from '@have/shared/i18n'
import { Button, Alert } from '@have/shared/ui/controls'
import { useSession } from '../../../app/providers'

export function PickupCode({order}: {order:PurchaseOrder}) {
  const {t} = useTranslation('hubPurchase')
  const {session} = useSession()
  const [pass,setPass] = useState<PickupPass | null>(null)
  const [now,setNow] = useState(Date.now())
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [order.id])
  useEffect(() => {
    if (!order.collection_deadline || order.status !== 'PENDING') return
    const tick = () => setNow(Date.now())
    const timer = setInterval(tick,1000)
    document.addEventListener('visibilitychange',tick)
    return () => {clearInterval(timer);document.removeEventListener('visibilitychange',tick)}
  },[pass,order.collection_deadline,order.status])
  const eligible = !!order.paid_at && order.collection_required && order.status === 'PENDING'
    && !!order.collection_deadline && new Date(order.collection_deadline).getTime() > now
  useEffect(() => {if(!eligible){active.current?.abort();setPass(null)}},[eligible])
  if (!eligible) return null
  const seconds = pass ? Math.max(0,Math.ceil((new Date(pass.expires_at).getTime()-now)/1000)) : 0
  const generate = async () => {
    if(busy)return
    const controller = new AbortController()
    active.current = controller
    setBusy(true);setPass(null);setError(false)
    try {
      const result = await session.authorized(token => hubPrescriptionApi.pickupPass(token,order.id,controller.signal))
      if(!controller.signal.aborted){setPass(result);setNow(Date.now())}
    } catch {if(!controller.signal.aborted)setError(true)}
    finally {if(!controller.signal.aborted)setBusy(false)}
  }
  return <section className="hub-pickup-code"><div><h2>{t('pickupTitle')}</h2><p>{t('pickupAt',{kiosk:order.terminal.display_name})}</p><p>{order.items.reduce((sum,item)=>sum+item.quantity_requested,0)} {t('pickupPacks')}</p></div>
    {error && <Alert>{t('pickupError')}</Alert>}
    {pass && seconds>0 ? <div className="hub-pickup-pass"><div className="hub-pickup-qr"><QRCodeSVG value={pass.code} size={220} marginSize={4} level="M" title={t('pickupTitle')}/></div><p role="timer" aria-live="off">{t('pickupExpires')} <bdi>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</bdi></p><p>{t('pickupConfirm')}</p><Button disabled={busy} onClick={()=>void generate()}>{t('pickupNew')}</Button></div> : <>
      {pass && <p role="status">{t('pickupExpired')}</p>}
      <Button variant="primary" disabled={busy} onClick={()=>void generate()}>{t(busy?'working':pass?'pickupNew':'pickupShow')}</Button>
    </>}
  </section>
}
