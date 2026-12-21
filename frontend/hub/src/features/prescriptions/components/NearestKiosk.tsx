import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '@have/shared/i18n'
import type { PurchaseTerminal } from '@have/shared/api/purchase'

type State='offer'|'searching'|'found'|'partial'|'denied'|'timeout'|'unavailable'|'unknown'|'dismissed'
export function distance(lat:number,lon:number,a:number,b:number) {
  const radians=Math.PI/180
  const h=Math.sin((a-lat)*radians/2)**2+Math.cos(lat*radians)*Math.cos(a*radians)*Math.sin((b-lon)*radians/2)**2
  return 2*Math.atan2(Math.sqrt(Math.min(1,h)),Math.sqrt(Math.max(0,1-h)))
}
export function coordinates(item:PurchaseTerminal) {
  const lat=Number(item.latitude),lon=Number(item.longitude)
  return item.latitude!=null&&item.longitude!=null&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180
}
export function NearestKiosk({machines,coverage,hidden,onSelect,onRefresh}:{machines:PurchaseTerminal[];coverage:Record<string,string>;hidden:boolean;onSelect:(serial:string)=>void;onRefresh:()=>void}) {
  const {t,i18n}=useTranslation('prescriptions')
  const [state,setState]=useState<State>('offer')
  const [remaining,setRemaining]=useState(16000)
  const [paused,setPaused]=useState(false)
  const [found,setFound]=useState<PurchaseTerminal|null>(null)
  const generation=useRef(0)
  const waitingForCoverage=useRef(false)
  const latest=useRef({machines,coverage,hidden});latest.current={machines,coverage,hidden}
  useEffect(()=>()=>{generation.current++},[])
  useEffect(()=>{if(hidden){generation.current++;setState('dismissed')}},[hidden])
  useEffect(()=>{
    if(state!=='offer'||paused||hidden)return
    let last=performance.now()
    const timer=setInterval(()=>{const now=performance.now();const delta=now-last;last=now;if(!document.hidden)setRemaining(value=>Math.max(0,value-delta))},100)
    return ()=>clearInterval(timer)
  },[state,paused,hidden])
  useEffect(()=>{if(remaining===0&&state==='offer')setState('dismissed')},[remaining,state])
  const dismiss=()=>{generation.current++;waitingForCoverage.current=false;setState('dismissed')}
  const search=()=>{
    const ticket=++generation.current
    const fleet=latest.current
    if(!fleet.machines.length||fleet.machines.some(item=>!fleet.coverage[item.serial_number]||fleet.coverage[item.serial_number]==='unknown')){setState('unknown');return}
    const eligible=fleet.machines.filter(item=>!item.is_disabled&&!item.maintenance&&!item.maintenance_enabled&&fleet.coverage[item.serial_number]==='all')
    if(!eligible.length){setState('partial');return}
    if(eligible.some(item=>!coordinates(item))){setState('unknown');return}
    if(!navigator.geolocation){setState('unavailable');return}
    setState('searching')
    navigator.geolocation.getCurrentPosition(position=>{
      if(ticket!==generation.current||latest.current.hidden)return
      // Re-evaluate the shared snapshot before making any claim.
      if(latest.current.coverage!==fleet.coverage){setState('unknown');return}
      const sorted=[...eligible].sort((a,b)=>a.serial_number.localeCompare(b.serial_number))
      let nearest=sorted[0],best=Infinity
      for(const kiosk of sorted){const value=distance(position.coords.latitude,position.coords.longitude,Number(kiosk.latitude),Number(kiosk.longitude));if(value<best){best=value;nearest=kiosk}}
      setFound(nearest);setState('found')
    },error=>{if(ticket===generation.current&&!latest.current.hidden)setState(error.code===1?'denied':error.code===3?'timeout':'unavailable')},{enableHighAccuracy:false,timeout:12000,maximumAge:60000})
  }
  useEffect(()=>{
    if(waitingForCoverage.current && machines.length && machines.every(item=>coverage[item.serial_number])) {
      waitingForCoverage.current=false
      search()
    }
  },[coverage])
  if(hidden||state==='dismissed')return null
  const address=found&&(i18n.language==='ar'?found.address_ar:found.address_en)
  return <aside className={`hub-rx-nearest is-${state}`} dir={i18n.language==='ar'?'rtl':'ltr'} aria-label={t('nearestTitle')} onMouseEnter={()=>setPaused(true)} onMouseLeave={()=>setPaused(false)} onFocus={()=>setPaused(true)} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setPaused(false)}}>
    <div className="hub-rx-nearest-heading"><span className="hub-rx-nearest-pin" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg></span><strong>{t('nearestTitle')}</strong><button type="button" className="hub-rx-nearest-close" aria-label={t('nearestDismiss')} onClick={dismiss}>×</button></div>
    <p role="status" aria-live="polite">{t(`nearest_${state}`,{name:found?.display_name,address})}</p>
    <div className="hub-rx-nearest-actions">{state==='offer'?<><button type="button" className="is-primary" onClick={search}>{t('nearestYes')}</button><button type="button" onClick={dismiss}>{t('nearestNo')}</button></>:state==='searching'?<button type="button" onClick={dismiss}>{t('nearestCancel')}</button>:state==='found'?<><button type="button" className="is-primary" onClick={()=>{if(found){onSelect(found.serial_number);dismiss()}}}>{t('nearestSelect')}</button><button type="button" onClick={dismiss}>{t('nearestDismiss')}</button></>:<><button type="button" onClick={dismiss}>{t('ok')}</button>{state!=='partial'&&<button type="button" className="is-primary" onClick={()=>{if(state==='unknown'){waitingForCoverage.current=true;setState('searching');onRefresh()}else search()}}>{t('nearestRetry')}</button>}</>}</div>
    {state==='offer'&&<div className="hub-rx-nearest-countdown" aria-hidden="true"><span style={{width:`${remaining/160}%`}}/></div>}
  </aside>
}
