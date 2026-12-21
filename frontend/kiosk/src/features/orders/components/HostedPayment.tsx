import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError } from '@have/shared/api'
import { terminalApi } from '@have/shared/api/terminal'
import { terminalPurchaseApi, isHostedCheckoutUrl, type PurchaseOrder } from '@have/shared/api/purchase'
import { useTranslation } from '@have/shared/i18n'
import { Button } from '@have/shared/ui/controls'
import { NumericKeypad } from '../../auth/components/NumericKeypad'
import { latinDigits } from '../../auth/schemas'
import { useSession } from '../../session/hooks/use-session'
import '../styles/hosted-payment.css'

type Open = { url: string; order: PurchaseOrder }
export function openHostedPayment(url: string, order: PurchaseOrder) {
  if (!isHostedCheckoutUrl(url)) throw new Error('Invalid payment destination')
  window.dispatchEvent(new CustomEvent<Open>('terminal-payment', {detail:{url,order}}))
}
export function HostedPayment() {
  const {controller,state}=useSession(), {i18n}=useTranslation(), navigate=useNavigate()
  const ar=i18n.language==='ar', text=(en:string,arabic:string)=>ar?arabic:en
  const [payment,setPayment]=useState<Open|null>(null), [pinStep,setPinStep]=useState(false)
  const [pin,setPin]=useState(''),[error,setError]=useState(''),[operation,setOperation]=useState<'extend' | 'cancel' | null>(null)
  const busy = operation !== null
  const [answerUntil,setAnswerUntil]=useState<number|null>(null),[now,setNow]=useState(Date.now)
  const [retryUntil, setRetryUntil] = useState(0)
  const retrySeconds = Math.max(0, Math.ceil((retryUntil - now) / 1000))
  const pinInput = useRef<HTMLInputElement>(null)
  const frame=useRef<HTMLIFrameElement>(null), generation=useRef(0), warningSent=useRef(false)
  const hard=payment ? new Date(payment.order.expires_at).getTime() : 0
  const warning=!!payment && state.remaining<=60 && Date.now()+state.remaining*1000<hard-1500
  const sync=async (item:Open,action:Parameters<typeof terminalApi.payment>[2],value?:string)=>{
    const result=await controller.request((token,signal)=>terminalApi.payment(token,item.order.id,action,value,signal))
    controller.paymentTiming(result.idle_expires_in)
  }
  useEffect(()=>{
    const open=async(event:Event)=>{
      const item=(event as CustomEvent<Open>).detail, current=++generation.current
      try {await sync(item,'open');if(current!==generation.current)return;setPayment(item);setError('');setPin('');setPinStep(false);setRetryUntil(0);setAnswerUntil(null);warningSent.current=false}
      catch {setError(text('Could not open payment. Please try again.','تعذر فتح الدفع. حاول مرة أخرى.'))}
    }
    window.addEventListener('terminal-payment',open)
    return()=>{generation.current++;window.removeEventListener('terminal-payment',open)}
  },[controller])
  useEffect(()=>{
    if(state.phase!=='guest'&&state.phase!=='customer'){generation.current++;setPayment(null);setPin('');setRetryUntil(0);setAnswerUntil(null);setError('');setOperation(null);setPinStep(false)}
  },[state.phase])
  const end=()=>{generation.current++;setPayment(null);controller.reset();navigate('/',{replace:true})}
  useEffect(()=>{
    if(!payment)return
    const timer=setInterval(()=>setNow(Date.now()),250)
    return()=>clearInterval(timer)
  },[payment])
  useEffect(()=>{
    if(!warning||!payment||warningSent.current)return
    warningSent.current=true;setAnswerUntil(Date.now()+20000)
    void sync(payment,'warning').catch(()=>end())
  },[warning,payment])
  useEffect(()=>{if(answerUntil && now>=answerUntil)end()},[now,answerUntil])
  useEffect(()=>{
    if(!payment)return
    let stopped=false,flight=false
    const poll=async()=>{
      if(flight)return
      flight=true
      try {
        const order=await controller.request((token,signal)=>terminalPurchaseApi.detail(token,payment.order.id,signal,true))
        if(stopped)return
        if(['COMPLETED','CANCELLED','REVIEW_REQUIRED'].includes(order.status) || order.collection_required) {
          generation.current++;setPayment(null);controller.paymentTiming(null)
          navigate('/payment-return?order_id='+order.id,{replace:true})
        }
      } catch { /* The session controller handles expiration. Keep the current checkout. */ }
      finally{flight=false}
    }
    const timer=setInterval(()=>void poll(),3000)
    const message=(event:MessageEvent)=>{
      if(event.source!==frame.current?.contentWindow || event.origin!==new URL(payment.url).origin)return
      if(['paymentSuccess','success','failure','urlRedirection','merchantStoreRedirect'].includes(event.data?.message))void poll()
    }
    window.addEventListener('message',message)
    return()=>{stopped=true;clearInterval(timer);window.removeEventListener('message',message)}
  },[payment,controller,navigate])
  const extend=async()=>{
    if(!payment || busy || retrySeconds > 0 || (pinStep && pin.length !== 4)) return
    const current=generation.current
    setOperation('extend');setError('')
    try {
      if(state.customer&&!pinStep){await sync(payment,'answer');if(current!==generation.current)return;setAnswerUntil(null);setPinStep(true)}
      else {await sync(payment,'extend',pin);if(current!==generation.current)return;setPin('');setPinStep(false);setAnswerUntil(null);warningSent.current=false;frame.current?.focus()}
    } catch (failure) {
      if(current!==generation.current)return
      if (failure instanceof ApiError && failure.status === 429) {
        setRetryUntil(Date.now() + (failure.retryAfter ?? 5) * 1000)
      } else if (failure instanceof ApiError && failure.status === 400 && pinStep) {
        setPin('')
        pinInput.current?.focus()
        setError(text('Incorrect PIN. Enter your Terminal PIN and try again.', 'الرمز الشخصي غير صحيح. أدخل رمز الجهاز وحاول مرة أخرى.'))
      } else if (failure instanceof ApiError && [0, 502, 503, 504].includes(failure.status)) {
        setError(text('Could not connect. Check the connection and try again.', 'تعذر الاتصال. تحقق من الاتصال وحاول مرة أخرى.'))
      } else {
        setError(text('Could not add more time to this payment.', 'تعذر تمديد وقت الدفع.'))
      }
    }
    finally{setOperation(null)}
  }
  const cancel=async()=>{
    if(!payment||busy)return
    setOperation('cancel')
    try {
      await controller.request((token,signal)=>terminalPurchaseApi.cancel(token,payment.order.id,signal))
      await sync(payment,'exit');setPayment(null);controller.paymentTiming(null);navigate('/payment-return?order_id='+payment.order.id)
    }catch{setError(text('Checking payment. Cancellation is not confirmed yet. Try again.','جار التحقق من الدفع. لم يتم تأكيد الإلغاء بعد. حاول مرة أخرى.'))}
    finally{setOperation(null)}
  }
  if(!payment)return error?<p role="alert">{error}</p>:null
  return <section className="terminal-hosted-payment" dir={ar?'rtl':'ltr'} aria-label={text('Secure payment','الدفع الآمن')}>
    <header><strong>{text('Secure payment','الدفع الآمن')}</strong><span role="timer">{Math.floor(state.remaining/60)}:{String(state.remaining%60).padStart(2,'0')}</span><Button disabled={busy} pending={operation === 'cancel'} onClick={()=>void cancel()}>{text('Cancel payment','إلغاء الدفع')}</Button></header>
    <iframe inert={warning} ref={frame} onLoad={()=>{
      try {
        const url=new URL(frame.current?.contentWindow?.location.href??'')
        if(url.origin===location.origin && url.pathname==='/payment-return' && url.searchParams.get('order_id')===payment.order.id){
          setPayment(null);controller.paymentTiming(null);navigate(url.pathname+url.search,{replace:true})
        }
      } catch { /* Hosted payment remains isolated by the browser. */ }
    }} title={text('Kashier secure checkout','الدفع الآمن عبر كاشير')} src={payment.url} allow="payment" />
    {!warning&&state.remaining<=60&&<p role="status">{text('Payment time is ending.','وقت الدفع يوشك على الانتهاء.')}</p>}
    {warning&&<div className="terminal-payment-shade"><section role="alertdialog" aria-modal="true" aria-label={text('More time','وقت إضافي')} onKeyDown={event=>{
        if(event.key!=='Tab')return
        const inputs=event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled),input')
        const first=inputs[0],last=inputs[inputs.length-1]
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
        if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
      }}>
      <h2>{text('Your session is about to end. Do you need more time?','جلستك على وشك الانتهاء. هل تحتاج إلى مزيد من الوقت؟')}</h2>
      {pinStep ? <form className="payment-pin-form" onSubmit={e=>{e.preventDefault();void extend()}}>
        <div className="payment-pin-entry">
          <label>{text('Enter your Terminal PIN','أدخل رمز الدخول للجهاز')}
            <input ref={pinInput} autoFocus type="password" dir="ltr" inputMode="none" pattern="[0-9]{4}" maxLength={4} value={pin}
              onChange={e=>setPin(latinDigits(e.target.value).replace(/\D/g,''))} autoComplete="off" />
          </label>
          <Button type="submit" variant="primary" pending={operation === 'extend'} disabled={busy || retrySeconds > 0 || pin.length !== 4}>{text('Continue payment','متابعة الدفع')}</Button>
          {retrySeconds > 0 && <p className="payment-pin-message" role="status">{retrySeconds >= state.remaining
            ? text('Too many attempts. The payment window will end before you can try again.', 'محاولات كثيرة. سينتهي وقت الدفع قبل أن تتمكن من إعادة المحاولة.')
            : text(`Too many attempts. Try again in ${retrySeconds} seconds.`, `محاولات كثيرة. أعد المحاولة بعد ${retrySeconds} ثانية.`)}</p>}
          {error && <p className="payment-pin-message" role="alert">{error}</p>}
        </div>
        <NumericKeypad disabled={busy} onKey={key => setPin(value => key === 'clear' ? '' : key === 'backspace' ? value.slice(0, -1) : (value + key).slice(0, 4))} />
      </form> : <><p role="timer">{text("Respond within","اختر خلال")} {Math.max(0,Math.ceil(((answerUntil??now)-now)/1000))} {text("seconds","ثانية")}</p><Button autoFocus variant="primary" disabled={busy} pending={operation === 'extend'} onClick={()=>void extend()}>{text('Yes','نعم')}</Button></>}
      <Button onClick={end}>{text('No, end session','لا، إنهاء الجلسة')}</Button>{!pinStep&&error&&<p role="alert">{error}</p>}
    </section></div>}{!warning&&error&&<p role="alert">{error}</p>}
  </section>
}
