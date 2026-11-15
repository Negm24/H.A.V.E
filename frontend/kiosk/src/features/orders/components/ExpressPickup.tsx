import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from '@have/shared/i18n'
import { terminalPickupApi, type PickupResult } from '@have/shared/api/purchase'
import { Button, Alert } from '@have/shared/ui/controls'
import { useSession } from '../../session/hooks/use-session'
import '../styles/pickup.css'

export function ExpressPickup() {
  const {t} = useTranslation('pickup')
  const {controller} = useSession()
  const navigate = useNavigate()
  const [entry,setEntry] = useState(false)
  const [code,setCode] = useState('')
  const [result,setResult] = useState<PickupResult | null>(null)
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [now,setNow] = useState(Date.now())
  const active = useRef<AbortController | null>(null)
  const flight = useRef(false)
  const [offerDeadline,setOfferDeadline] = useState(0)
  const reset = () => {
    active.current?.abort()
    flight.current = false
    setCode('');setResult(null);setEntry(false);setError('');setBusy(false);setOfferDeadline(0)
  }
  useEffect(() => () => {active.current?.abort()},[])
  const scan = async (value:string) => {
    if(flight.current || result)return
    if(!/^HAVE-PICKUP:[A-Za-z0-9_-]{43}$/.test(value)){setError(t('invalid'));return}
    const request = new AbortController()
    active.current = request
    flight.current = true
    setBusy(true);setError('')
    try {
      const found = await terminalPickupApi.scan(value,request.signal)
      if(!request.signal.aborted){setCode(value);setResult(found);setEntry(false);setNow(Date.now())}
    } catch {if(!request.signal.aborted){setEntry(true);setError(t('scanError'))}}
    finally {if(!request.signal.aborted){flight.current=false;setBusy(false)}}
  }
  const latestScan = useRef(scan)
  latestScan.current = scan
  useEffect(() => {
    let buffer = '', last = 0
    const reader = (event:KeyboardEvent) => {
      if(event.target instanceof HTMLElement && event.target.closest('input,textarea'))return
      if(event.key === 'Enter') {
        if(buffer.startsWith('HAVE-PICKUP:')){event.preventDefault();void latestScan.current(buffer)}
        buffer='';return
      }
      if(event.key.length !== 1)return
      if(Date.now()-last>250)buffer=''
      last=Date.now()
      buffer=(buffer+event.key).slice(-80)
    }
    window.addEventListener('keydown',reader)
    return()=>window.removeEventListener('keydown',reader)
  },[])
  useEffect(() => {
    if(!result && !entry)return
    const timer=setInterval(()=>setNow(Date.now()),1000)
    return()=>clearInterval(timer)
  },[result,entry])
  useEffect(() => {
    if(busy)return
    if(result?.status === 'SCANNED' && new Date(result.expires_at).getTime()<=now)reset()
    if(offerDeadline && offerDeadline<=now)reset()
  },[now,result,busy,offerDeadline])
  const act = async (action:'confirm'|'dismiss') => {
    if(flight.current || !result)return
    const request=new AbortController()
    active.current=request;flight.current=true;setBusy(true);setError('')
    try {
      const updated=await terminalPickupApi[action](code,request.signal)
      if(!request.signal.aborted){setResult(updated);setOfferDeadline(Date.now()+60000)}
    } catch {if(!request.signal.aborted)setError(t('unconfirmed'))}
    finally {if(!request.signal.aborted){flight.current=false;setBusy(false)}}
  }
  const signIn = async () => {
    const phone=result?.phone_number
    if(!phone || busy)return
    setBusy(true)
    controller.preparePinLogin(phone)
    controller.chooseLanguage()
    const started=await controller.start('en')
    if(started && controller.getSnapshot().phase === 'guest')navigate('/auth/pin',{replace:true})
  }
  if(!entry && !result && !busy)return <div className="terminal-pickup-launch"><p>{t('haveOrder')}</p><Button onClick={()=>{setEntry(true);setOfferDeadline(Date.now()+60000)}}>{t('scan')}</Button></div>
  const offer=result && result.status !== 'SCANNED'
  return <section className="terminal-pickup" role="dialog" aria-modal="true" aria-label={t('title')}>
    <h1>{t(offer ? result.status === 'COMPLETED' ? 'collected' : 'saved' : 'title')}</h1>
    {error && <Alert>{error}</Alert>}
    {!result && <form onSubmit={event=>{event.preventDefault();void scan(code.trim())}}><label>{t('code')}<input autoFocus value={code} onChange={event=>setCode(event.target.value)} disabled={busy} autoComplete="off" spellCheck={false}/></label><p>{t('readerHint')}</p><Button type="submit" variant="primary" disabled={busy || !code}>{t('scan')}</Button><Button type="button" disabled={busy} onClick={reset}>{t('finish')}</Button></form>}
    {result && !offer && <><p>{t('reference')} <bdi>{result.reference_suffix}</bdi></p><strong className="terminal-pickup-count">{t('packs',{count:result.pack_count})}</strong><p>{t('confirmHint')}</p><p>{t('expires')} <bdi>{Math.max(0,Math.ceil((new Date(result.expires_at).getTime()-now)/1000))}</bdi></p><div className="terminal-pickup-actions"><Button disabled={busy} onClick={()=>void act('dismiss')}>{t('notNow')}</Button><Button variant="primary" disabled={busy} onClick={()=>void act('confirm')}>{t(busy?'working':'collect')}</Button></div></>}
    {offer && <><p>{t('browse')}</p><div className="terminal-pickup-actions"><Button disabled={busy} onClick={reset}>{t('finish')}</Button><Button variant="primary" disabled={busy} onClick={()=>void signIn()}>{t('signIn')}</Button></div></>}
  </section>
}
