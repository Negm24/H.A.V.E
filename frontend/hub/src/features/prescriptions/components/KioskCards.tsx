import { useState } from 'react'
import { useTranslation } from '@have/shared/i18n'
import type { PurchaseTerminal } from '@have/shared/api/purchase'

import { KioskMapPreview, kioskMapsUrl } from './KioskMapPreview'

export function KioskCards({ machines, coverage, selected, disabled, onSelect }: { machines: PurchaseTerminal[]; coverage: Record<string,'all'|'some'|'none'|'unknown'>; selected: string; disabled: boolean; onSelect: (serial: string) => void }) {
  const {t,i18n}=useTranslation('prescriptions')
  const [expanded,setExpanded]=useState(false)
  const visible=selected && !expanded ? machines.filter(item=>item.serial_number===selected) : machines
  return <section className="hub-rx-locations" aria-label={t('chooseKiosk')}>
    <div className="hub-rx-location-heading"><div><h2>{t('chooseKiosk')}</h2><p>{t('locationHint')}</p></div>{selected && <button type="button" disabled={disabled} onClick={()=>setExpanded(value=>!value)}>{t(expanded?'closeLocations':'changeKiosk')}</button>}</div>
    <div className="hub-rx-location-grid">{visible.map(item=>{
      const stock=coverage[item.serial_number]
      const blocked=!!(item.is_disabled||item.maintenance||item.maintenance_enabled)
      const address=i18n.language==='ar'?item.address_ar:item.address_en
      const maps=kioskMapsUrl(item)
      return <article key={item.serial_number} className={`hub-rx-location-card ${selected===item.serial_number?'is-selected':''} ${blocked?'is-unavailable':''} ${stock==='none'?'has-no-medicines':''}`}>
        <KioskMapPreview location={item}/>
        <div className="hub-rx-location-body"><span className="hub-rx-location-state">{t(blocked?'kioskUnavailable':selected===item.serial_number?'selectedKiosk':'collectionKiosk')}</span><div className="hub-rx-location-title"><h3>{item.display_name}</h3><span className={`hub-rx-coverage is-${stock ?? 'checking'}`} role="status">{t(stock ? `coverage_${stock}` : 'checkingStock')}</span></div>{stock==='none' && <p className="hub-rx-no-stock"><span aria-hidden="true">!</span>{t('noKioskMedicines')}</p>}<p dir="auto">{address}</p>
          <div className="hub-rx-location-actions"><button type="button" aria-pressed={selected===item.serial_number} aria-label={`${t('selectKiosk')} · ${item.display_name}`} disabled={disabled||blocked||!stock||stock==='none'||stock==='unknown'} onClick={()=>{onSelect(item.serial_number);setExpanded(false)}}>{t(selected===item.serial_number?'selectedKiosk':'selectKiosk')}<span aria-hidden="true">{selected===item.serial_number?'✓':'→'}</span></button><a href={maps} target="_blank" rel="noopener noreferrer">{t('googleMaps')} ↗</a></div>
        </div>
      </article>
    })}</div>
  </section>
}
