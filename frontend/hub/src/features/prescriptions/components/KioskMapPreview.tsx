import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import type { PurchaseTerminal } from '@have/shared/api/purchase'
import { useTranslation } from '@have/shared/i18n'
import '../styles/kiosk-map.css'

const KioskMap = lazy(() => import('./KioskMap').catch(() => ({ default: MapUnavailable })))

type MapLocation = Pick<PurchaseTerminal, 'latitude' | 'longitude' | 'display_name' | 'address_en' | 'address_ar'>

function MapUnavailable() {
  const { t } = useTranslation('prescriptions')
  return <p>{t('mapUnavailable')}</p>
}

function coordinates(location: MapLocation) {
  if (!location.latitude?.trim() || !location.longitude?.trim()) return null
  const latitude = Number(location.latitude)
  const longitude = Number(location.longitude)
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null
}

export function kioskMapsUrl(location: MapLocation) {
  const point = coordinates(location)
  const query = point ? `${point.latitude},${point.longitude}` : location.address_en || location.address_ar || location.display_name
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
}

export function KioskMapPreview({ location }: { location: MapLocation }) {
  const node = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(false)
  const point = coordinates(location)

  useEffect(() => {
    if (!node.current) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true)
        observer.disconnect()
      }
    }, { rootMargin: '100px' })
    observer.observe(node.current)
    return () => observer.disconnect()
  }, [])

  return <div ref={node} className="hub-rx-map">
    {point ? visible && <Suspense fallback={null}><KioskMap {...point} name={location.display_name} /></Suspense> : <MapUnavailable />}
  </div>
}
