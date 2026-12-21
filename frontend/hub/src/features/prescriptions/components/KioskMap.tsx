import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useTranslation } from '@have/shared/i18n'

export default function KioskMap({latitude,longitude,name}:{latitude:number;longitude:number;name:string}) {
  const {t}=useTranslation('prescriptions')
  const node=useRef<HTMLDivElement>(null)
  const map=useRef<L.Map|null>(null)
  useEffect(()=>{
    if(!node.current)return
    const instance=L.map(node.current,{zoomControl:false,scrollWheelZoom:false,attributionControl:false,zoomAnimation:!matchMedia('(prefers-reduced-motion: reduce)').matches,fadeAnimation:!matchMedia('(prefers-reduced-motion: reduce)').matches}).setView([latitude,longitude],17)
    map.current=instance
    L.control.zoom({position:'topright'}).addTo(instance)
    L.control.attribution({prefix:false}).addTo(instance)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,referrerPolicy:'strict-origin-when-cross-origin',attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>'}).addTo(instance)
    L.marker([latitude,longitude],{keyboard:false,icon:L.divIcon({className:'hub-rx-map-pin',html:'<svg viewBox="0 0 36 48" aria-hidden="true"><path d="M18 46S2 27 2 18a16 16 0 1 1 32 0c0 9-16 28-16 28Z" fill="currentColor" stroke="white" stroke-width="2.5"/><circle cx="18" cy="18" r="6" fill="white"/></svg>',iconSize:[36,48],iconAnchor:[18,46]})}).addTo(instance)
    const resize=new ResizeObserver(()=>instance.invalidateSize());resize.observe(node.current)
    return ()=>{resize.disconnect();instance.remove();map.current=null}
  },[latitude,longitude])
  return <><div ref={node} className="hub-rx-leaflet" role="region" aria-label={t('mapTitle',{name})}/><button type="button" className="hub-rx-recenter" aria-label={t('recenterKiosk',{name})} onClick={()=>map.current?.setView([latitude,longitude],17,{animate:false})}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/></svg></button></>
}
