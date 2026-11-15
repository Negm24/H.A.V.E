import {useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject} from 'react';
import {useTranslation} from '@have/shared/i18n';

export function MedicineSearchResults({anchor,open,close,query,change,children}: {anchor:RefObject<HTMLDivElement|null>;open:boolean;close:()=>void;query:string;change:(value:string)=>void;children:ReactNode}) {
 const {t}=useTranslation('advisor');
 const [mobile,setMobile]=useState(()=>matchMedia('(max-width:700px)').matches);
 const dialog=useRef<HTMLDialogElement>(null);
 const input=useRef<HTMLInputElement>(null);
 useEffect(()=>{const media=matchMedia('(max-width:700px)');const update=()=>setMobile(media.matches);media.addEventListener('change',update);return()=>media.removeEventListener('change',update);},[]);
 useLayoutEffect(()=>{
  if(!mobile||!open||!dialog.current)return;
  const sheet=dialog.current;const y=scrollY;
  const original={position:document.body.style.position,top:document.body.style.top,width:document.body.style.width};
  document.body.style.position='fixed';document.body.style.top=`-${y}px`;document.body.style.width='100%';
  sheet.showModal();input.current?.focus({preventScroll:true});
  const resize=()=>{const viewport=visualViewport;sheet.style.height=`${viewport?.height??innerHeight}px`;sheet.style.top=`${viewport?.offsetTop??0}px`;};
  resize();visualViewport?.addEventListener('resize',resize);visualViewport?.addEventListener('scroll',resize);
  return()=>{visualViewport?.removeEventListener('resize',resize);visualViewport?.removeEventListener('scroll',resize);sheet.close();Object.assign(document.body.style,original);window.scrollTo({top:y,behavior:'instant'});anchor.current?.querySelector<HTMLElement>('h2')?.focus({preventScroll:true});};
 },[mobile,open,anchor]);
 if(!mobile)return <>{children}</>;
 return <dialog ref={dialog} className="advisor-medicine-search-screen" aria-label={t('addMedicine')} onCancel={event=>{event.preventDefault();close();}}>
  <header><button type="button" aria-label={t('back')} onClick={close}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m14 5-7 7 7 7M7 12h14"/></svg></button><h2>{t('addMedicine')}</h2></header>
  <div className="advisor-medicine-screen-input"><label htmlFor="advisor-mobile-medicine-query">{t('searchMedicines')}</label><div><input id="advisor-mobile-medicine-query" ref={input} value={query} onChange={event=>change(event.target.value)} autoComplete="off" type="text" enterKeyHint="search"/><button type="button" disabled={!query} aria-label={t('clearSearch')} onClick={()=>{change('');input.current?.focus();}}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div></div>
  <div className="advisor-medicine-screen-results">{query.trim()?children:<p className="advisor-empty">{t('medicineSearchHint')}</p>}</div>
 </dialog>;
}
