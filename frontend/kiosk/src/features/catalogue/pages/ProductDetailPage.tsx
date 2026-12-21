import { useEffect, useState } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { useTranslation } from '@have/shared/i18n'
import { Button, ImagePlaceholder, StockBadge } from '@have/shared/ui/controls'
import { terminalApi } from '@have/shared/api/terminal'
import { ApiError } from '@have/shared/api'
import { BrandLoading, PageLoadFailure, RefreshFailure } from '@have/shared/brand'
import { useSession } from '../../session/hooks/use-session'
import { useCatalogue } from '../hooks/use-catalogue'
import { CatalogueFrame } from '../components/CatalogueFrame'

export function ProductDetailPage() {
  const { productId } = useParams()
  return <ProductDetail key={productId} id={Number(productId)} />
}

function ProductDetail({ id }: { id: number }) {
  const location = useLocation()
  const { t, i18n } = useTranslation('catalogue')
  const { controller } = useSession()
  const { products, cart, setQuantity, busy } = useCatalogue()
  const product = products.find(item => item.id === id)
  const [quantity, selectQuantity] = useState(1)
  const [status, setStatus] = useState<'loading' | 'loaded' | 'missing' | 'failed'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [detail, setDetail] = useState<typeof product>()
  useEffect(() => {
    if (!Number.isSafeInteger(id) || id < 1) { setStatus('missing'); return }
    let current = true
    void controller.request((token, signal) => terminalApi.product(token, id, signal)).then(value => {
      if (current) { setDetail(value); setStatus('loaded') }
    }).catch(cause => {
      if (current) setStatus(cause instanceof ApiError && cause.status === 404 ? 'missing' : 'failed')
    })
    return () => { current = false }
  }, [controller, id, attempt])
  const item = status === 'missing' ? undefined : product ?? detail
  const arabic = i18n.language === 'ar'
  const name = item ? (arabic ? item.name_ar : item.name_en) : ''
  const existing = cart.items.find(line => line.product_id === id)?.quantity || 0
  const limit = Math.max(0, (item?.quantity_limit || 0) - existing)
  if (!item && status === 'failed') return <PageLoadFailure app="kiosk" />
  return <CatalogueFrame requiresCatalogue={false} title={t('details')} back={location.state?.from?.startsWith('/browse') ? location.state.from : '/browse'}>
    {item && <RefreshFailure failed={status === 'failed' || (attempt > 0 && status === 'loading')} pending={status === 'loading'} retry={() => { setStatus('loading'); setAttempt(value => value + 1) }} />}
    {!item ? <div className="catalogue-empty">{status === 'loading' ? <BrandLoading>{t('loading')}</BrandLoading> : t('unavailableProduct')}</div> : <div className="product-detail">
      <ImagePlaceholder className="product-detail-image" src={item.image_url} label={t('image')} />
      <div className="product-detail-main"><div className="product-detail-copy catalogue-scroll"><h1>{name} <bdi>{item.strength}</bdi></h1><p>{item.pack_description}</p>
        <div className="detail-price"><b>{item.price} {t('currency')}</b><StockBadge quantity={item.stock_quantity} label={item.stock_quantity ? t('left', { count: item.stock_quantity }) : t('outOfStock')} /><span className="prescription-badge">{t(item.requires_prescription ? 'prescription' : 'noPrescription')}</span></div>
        <dl><dt>{t('ingredient')}</dt><dd>{item.active_ingredient || '—'}</dd><dt>{t('form')}</dt><dd>{item.dosage_form || '—'}</dd></dl>
        <section className="product-instructions"><h3>{t('instructions')}</h3><p>{arabic ? item.usage_instructions_ar : item.usage_instructions_en}</p></section>
        <section className="product-warnings"><h3>{t('warnings')}</h3><p>{(arabic ? item.warnings_ar : item.warnings_en) || '—'}</p></section>
      </div><div className="detail-actions"><div className="quantity-control"><Button aria-label={t('decrease')} disabled={quantity <= 1} onClick={() => selectQuantity(q => q - 1)}>−</Button><output>{Math.min(quantity, Math.max(1, limit))}</output><Button aria-label={t('increase')} disabled={quantity >= limit} onClick={() => selectQuantity(q => q + 1)}>+</Button></div><Button variant="primary" disabled={busy || limit === 0} onClick={() => void setQuantity(item.id, existing + Math.min(quantity, limit))}>{t('addToCart')}</Button></div></div>
    </div>}
  </CatalogueFrame>
}
