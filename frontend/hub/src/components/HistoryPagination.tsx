import { useTranslation } from '@have/shared/i18n'
import { Button } from '@have/shared/ui/controls'

export function HistoryPagination({ page, next, pending, onPage, label }: {
  page: number; next: number | null; pending: boolean; onPage: (page: number) => void; label: string
}) {
  const { t } = useTranslation('hubPurchase')
  if (page === 1 && next === null) return null
  return <nav className="hub-history-pagination" aria-label={label}>
    <Button disabled={pending || page === 1} onClick={() => onPage(page - 1)}>{t('previousPage')}</Button>
    <span aria-live="polite">{t('pageNumber', { page })}</span>
    <Button disabled={pending || next === null} onClick={() => { if (next !== null) onPage(next) }}>{t('nextPage')}</Button>
  </nav>
}
