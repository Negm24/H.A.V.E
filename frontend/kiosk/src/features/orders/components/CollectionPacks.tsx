import type { CollectionAvailability } from '@have/shared/api/purchase'
import { useTranslation } from '@have/shared/i18n'

export function CollectionPacks({ collection, language }: { collection: CollectionAvailability; language: string }) {
  const { t } = useTranslation('orders', { lng: language })
  const unavailable = collection.pack_count === 0
  const held = collection.reserved_until ? collection.remaining_reserved_pack_count ?? collection.remaining_pack_count : 0
  const availableAnywhere = collection.remaining_pack_count - held
  return <div className="terminal-collection-packs">
    <p>{t(unavailable ? 'pickupNoStock' : 'pickupHere', { count: collection.pack_count })}</p>
    {!unavailable && <ul>{collection.items.map(item => <li key={item.line_id}>
      <bdi>{language === 'ar' ? item.name_ar : item.name_en}</bdi> · <bdi>× {item.quantity}</bdi>
    </li>)}</ul>}
    {held > 0 && collection.reserved_until && <p>{t('pickupRemainingReserved', { count: held, kiosk: collection.reservation_kiosk,
      time: new Date(collection.reserved_until).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' }) })}</p>}
    {availableAnywhere > 0 && <p>{t('pickupRemainingAnywhere', { count: availableAnywhere })}</p>}
  </div>
}
