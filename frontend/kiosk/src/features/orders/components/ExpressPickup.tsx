import { SuccessMark } from '@have/shared/brand'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from '@have/shared/i18n'
import { terminalPickupApi, type PickupResult } from '@have/shared/api/purchase'
import { Button, Alert } from '@have/shared/ui/controls'
import { useSession } from '../../session/hooks/use-session'
import { CollectionPacks } from './CollectionPacks'
import '../styles/pickup.css'

export function ExpressPickup() {
  const {t} = useTranslation('pickup')
  const {controller} = useSession()
  const navigate = useNavigate()
  const [entry,setEntry] = useState(false)
  const [language, setLanguage] = useState<'en' | 'ar'>('en')
  const [code,setCode] = useState('')
  const [result,setResult] = useState<PickupResult | null>(null)
  const [busy,setBusy] = useState(false)
  const [pendingAction,setPendingAction] = useState<'confirm' | 'dismiss' | null>(null)
  const [error,setError] = useState('')
  const [now,setNow] = useState(Date.now())
  const active = useRef<AbortController | null>(null)
  const flight = useRef(false)
  const [offerDeadline,setOfferDeadline] = useState(0)
  const reset = () => {
    active.current?.abort()
    flight.current = false
    setCode('');setResult(null);setEntry(false);setError('');setBusy(false);setOfferDeadline(0);setLanguage('en')
  }
  useEffect(() => () => {active.current?.abort()},[])
  const scan = async (value:string) => {
    if(flight.current || result)return
    if(!/^HAVE-PICKUP:[A-Za-z0-9_-]{43}$/.test(value)){setError('invalid');return}
    const request = new AbortController()
    active.current = request
    flight.current = true
    setBusy(true);setError('')
    try {
      const found = await terminalPickupApi.scan(value,request.signal)
      if(!request.signal.aborted){
        setCode(value);setResult(found);setEntry(false);setNow(Date.now())
        setOfferDeadline(found.status === 'UNAVAILABLE' ? Date.now() + 60_000 : 0)
      }
    } catch {if(!request.signal.aborted){setEntry(true);setError('scanError');setOfferDeadline(Date.now()+60000)}}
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
    active.current=request;flight.current=true;setBusy(true);setPendingAction(action);setError('')
    try {
      const updated=await terminalPickupApi[action](code,request.signal)
      if(!request.signal.aborted){setResult(updated);setOfferDeadline(Date.now()+60000)}
    } catch {if(!request.signal.aborted)setError(result.collection ? 'pickupChanged' : 'unconfirmed')}
    finally {if(!request.signal.aborted){flight.current=false;setBusy(false);setPendingAction(null)}}
  }
  const signIn = async () => {
    const phone=result?.phone_number
    if(!phone || busy)return
    setBusy(true)
    controller.preparePinLogin(phone)
    controller.chooseLanguage()
    const started=await controller.start(language)
    setBusy(false)
    if(started && controller.getSnapshot().phase === 'guest')navigate('/auth/pin',{replace:true})
  }
  if(!entry && !result && !busy)return <div className="terminal-pickup-launch"><p>{t('haveOrder', { lng: 'en' })} <bdi lang="ar">{t('haveOrder', { lng: 'ar' })}</bdi></p><Button onClick={()=>{setEntry(true);setOfferDeadline(Date.now()+60000)}}>{t('scan', { lng: 'en' })} <bdi lang="ar">{t('scan', { lng: 'ar' })}</bdi></Button></div>
  const copy = (key: string, params?: { count: number }) => t(key, { lng: language, ...params })
  const unavailable = result?.status === 'UNAVAILABLE'
  const offer=result && !unavailable && result.status !== 'SCANNED'
  return <section className="terminal-pickup" role="dialog" aria-modal="true" aria-label={copy('title')} lang={language} dir={language === 'ar' ? 'rtl' : 'ltr'}>
    <div className="terminal-pickup-language" role="group" aria-label={copy('language')}>
      <Button type="button" lang="en" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</Button>
      <Button type="button" lang="ar" aria-pressed={language === 'ar'} onClick={() => setLanguage('ar')}>العربية</Button>
    </div>
    {offer && result.status === 'COMPLETED' && <SuccessMark size={54} title="" />}
    <h1>{copy(offer ? result.status === 'COMPLETED' ? 'collected' : 'saved' : 'title')}</h1>
    {error && <Alert>{copy(error)}</Alert>}
    {!result && <form onSubmit={event=>{event.preventDefault();void scan(code.trim())}}><label>{copy('code')}<input autoFocus value={code} onChange={event=>setCode(event.target.value)} disabled={busy} autoComplete="off" spellCheck={false}/></label><p>{copy('readerHint')}</p><Button type="submit" variant="primary" pending={busy} disabled={!code}>{copy('scan')}</Button><Button type="button" disabled={busy} onClick={reset}>{copy('finish')}</Button></form>}
    {unavailable && result.collection && <><CollectionPacks collection={result.collection} language={language} /><Button onClick={reset}>{copy('finish')}</Button></>}
    {result?.status === 'SCANNED' && <><p>{copy('reference')} <bdi>{result.reference_suffix}</bdi></p>{result.collection
      ? <CollectionPacks collection={result.collection} language={language} />
      : <><strong className="terminal-pickup-count">{copy('packs',{count:result.pack_count})}</strong><p>{copy('confirmHint')}</p></>}
      <p>{copy('expires')} <bdi>{Math.max(0,Math.ceil((new Date(result.expires_at).getTime()-now)/1000))}</bdi></p><div className="terminal-pickup-actions"><Button disabled={busy} pending={pendingAction === 'dismiss'} onClick={()=>void act('dismiss')}>{copy('notNow')}</Button><Button variant="primary" disabled={busy} pending={pendingAction === 'confirm'} onClick={()=>void act('confirm')}>{copy('collect')}</Button></div></>}
    {offer && <><p>{result.status === 'COMPLETED' && !!result.collection?.remaining_pack_count ? copy('partialCollected', { count: result.collection.remaining_pack_count }) : copy('browse')}</p><div className="terminal-pickup-actions"><Button disabled={busy} onClick={reset}>{copy('finish')}</Button><Button variant="primary" pending={busy} onClick={()=>void signIn()}>{copy('signIn')}</Button></div></>}
  </section>
}
