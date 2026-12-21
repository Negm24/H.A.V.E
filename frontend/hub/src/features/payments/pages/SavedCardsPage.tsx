import { AutoPharmMark, BrandLoading, CrackedMark } from '@have/shared/brand'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { hubPurchaseApi, type SavedCard } from '@have/shared/api/purchase'
import { useTranslation } from '@have/shared/i18n'
import { CatalogueModal } from '@have/shared/ui/catalogue'
import { Alert, Button } from '@have/shared/ui/controls'
import { ClockIcon, RefreshCwIcon, ScanQrCodeIcon, ShieldCheckIcon, ShoppingCartIcon } from '@have/shared/ui/icons'
import { useSession } from '../../../app/providers'
import '../styles/payment-methods.css'

type CardList = { status: 'loading' | 'unavailable' } | { status: 'ready'; cards: SavedCard[] }

function PaymentGuideIcon({ kind }: { kind: 'save' | 'card' | 'kiosk' }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind === 'kiosk' ? <>
      <rect x="3" y="3" width="12" height="18" rx="2" />
      <path d="M6 7h6v5H6zM7 16h4m7-8a6 6 0 0 1 0 8m2-10a9 9 0 0 1 0 12" />
    </> : <>
      <rect x="2" y="5" width={kind === 'save' ? 17 : 20} height="13" rx="2" />
      <path d="M2 9h17M5 14h4" />
      {kind === 'save' && <><circle cx="17" cy="16" r="5" fill="var(--color-surface)" /><path d="m15 16 1.5 1.5L19 15" /></>}
    </>}
  </svg>
}

function cardExpiry(card: SavedCard) {
  const { expiry_month: month, expiry_year: year } = card
  if (!/^(0?[1-9]|1[0-2])$/.test(month) || !/^(\d{2}|\d{4})$/.test(year)) return null
  const deadline = new Date(year.length === 2 ? 2000 + Number(year) : Number(year), Number(month), 1)
  const remaining = deadline.getTime() - Date.now()
  return {
    date: `${month.padStart(2, '0')}/${year.slice(-2)}`,
    status: remaining <= 0 ? 'expired' : remaining <= 60 * 86400_000 ? 'cardExpiresSoon' : null,
  } as const
}

function CardFace({ card }: { card?: SavedCard }) {
  const { t } = useTranslation('hubPurchase')
  const expiry = card && cardExpiry(card)
  const brand = card && card.brand !== 'Card' ? card.brand : t('genericCard')
  return <div className={`hub-payment-face${card?.brand.toLowerCase() === 'mastercard' ? ' is-dark' : ''}`} aria-hidden={card ? undefined : true}>
    <span className="hub-payment-watermark"><AutoPharmMark size={128} theme="dark" title="" /></span>
    <div className="hub-payment-face-top">
      <svg width="32" height="25" viewBox="0 0 32 25" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="30" height="23" rx="4" fill="#f2e4ad" stroke="currentColor" />
        <path d="M11 1v23m10 0V1M1 8h10m10 0h10M1 16h10m10 0h10" stroke="currentColor" />
      </svg>
      <span className="hub-payment-brand"><bdi>{brand}</bdi></span>
    </div>
    <bdi dir="ltr" className="hub-payment-number"><span aria-hidden="true">•••• •••• ••••</span>{' '}<span>{card?.last_four ?? '••••'}</span></bdi>
    <dl className="hub-payment-face-details">
      <div><dt>{t('cardholder')}</dt><dd><bdi>{card ? card.cardholder_name || '—' : t('cardholderPlaceholder')}</bdi></dd></div>
      <div className="hub-payment-face-expiry">
        <dt className="have-feedback-sr">{t('cardExpiry')}</dt>
        <dd>{expiry?.status && <span className="hub-payment-expiry"><ClockIcon />{t(expiry.status)}</span>}<bdi dir="ltr">{expiry?.date ?? (card ? '—' : 'MM/YY')}</bdi></dd>
      </div>
    </dl>
  </div>
}

export function SavedCardsPage() {
  const { t } = useTranslation('hubPurchase')
  const { session } = useSession()
  const [list, setList] = useState<CardList>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [guideOpen, setGuideOpen] = useState(false)
  const [selected, select] = useState<SavedCard | null>(null)
  const [pending, setPending] = useState(false)
  const [removal, setRemoval] = useState<'removed' | 'unconfirmed' | null>(null)
  const mutation = useRef<AbortController | null>(null)
  const feedback = useRef<HTMLParagraphElement>(null)
  const recovery = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const controller = new AbortController()
    void session.authorized(token => hubPurchaseApi.cards(token, controller.signal), true).then(
      result => { if (!controller.signal.aborted) setList({ status: 'ready', cards: result.cards }) },
      () => { if (!controller.signal.aborted) setList({ status: 'unavailable' }) },
    )
    return () => controller.abort()
  }, [session, attempt])
  useEffect(() => () => mutation.current?.abort(), [session])
  useEffect(() => {
    if (removal === 'removed') feedback.current?.focus()
    if (removal === 'unconfirmed') recovery.current?.focus()
  }, [removal])

  const reload = () => {
    setRemoval(null)
    setList({ status: 'loading' })
    setAttempt(value => value + 1)
  }

  const confirmRemoval = async () => {
    if (!selected || mutation.current) return
    const controller = new AbortController()
    mutation.current = controller
    setPending(true)
    setRemoval(null)
    try {
      await session.authorized(token => hubPurchaseApi.removeCard(token, selected.id, controller.signal))
      if (controller.signal.aborted) return
      setList(previous => previous.status === 'ready'
        ? { status: 'ready', cards: previous.cards.filter(card => card.id !== selected.id) } : previous)
      setRemoval('removed')
    } catch {
      if (!controller.signal.aborted) setRemoval('unconfirmed')
    } finally {
      mutation.current = null
      if (!controller.signal.aborted) {
        setPending(false)
        select(null)
      }
    }
  }

  const empty = list.status === 'ready' && !list.cards.length
  return <section className="hub-payment-methods">
    <Link className="hub-payment-back" to="/profile"><span aria-hidden="true">‹</span> {t('backToProfile')}</Link>
    <header>
      <h1>{t('savedCards')}</h1>
      <p>{t('savedCardsSubtitle')}</p>
    </header>

    {removal === 'removed' && <p className="hub-payment-feedback" role="status" tabIndex={-1} ref={feedback}>{t('cardRemoved')}</p>}
    {removal === 'unconfirmed' && <Alert>
      <div className="hub-payment-recovery"><span>{t('cardRemovalUnconfirmed')}</span>
        <Button type="button" ref={recovery} onClick={reload}>{t('checkSavedCards')}</Button>
      </div>
    </Alert>}

    {list.status === 'loading' && <div className="hub-payment-state"><BrandLoading>{t('loading')}</BrandLoading></div>}
    {list.status === 'unavailable' && <div className="hub-payment-state hub-payment-unavailable">
      <CrackedMark size={96} animated title="" />
      <div role="status"><h2>{t('cardsUnavailable')}</h2><p>{t('cardsUnavailableDescription')}</p></div>
      <Button variant="primary" onClick={reload}><RefreshCwIcon />{t('tryCardListAgain')}</Button>
    </div>}
    {empty && <div className="hub-payment-state hub-payment-empty">
      <CardFace />
      <div><h2>{t('noCards')}</h2><p>{t('noCardsDescription')}</p></div>
    </div>}
    {list.status === 'ready' && list.cards.length > 0 && <section className="hub-payment-saved" aria-labelledby="hub-payment-list">
      <div className="hub-payment-list-heading">
        <h2 id="hub-payment-list">{t('savedCardsList')}</h2>
        <span>{t('savedCardCount', { count: list.cards.length })}</span>
      </div>
      <div className="hub-payment-list">
        {list.cards.map(card => {
          const expiry = cardExpiry(card)
          return <article key={card.id} className="hub-payment-card">
            <CardFace card={card} />
            <div className="hub-payment-card-meta">
              {expiry && expiry.status !== 'expired' && <span className="hub-payment-kiosk"><ScanQrCodeIcon />{t('savedForKiosks')}</span>}
              {expiry?.date && <p>{t('cardExpiry')} <bdi dir="ltr">{expiry.date}</bdi></p>}
            </div>
            <div className="hub-payment-card-actions">
              <Button type="button" disabled={removal === 'unconfirmed'}
                aria-label={t('removeCardEnding', { digits: card.last_four })} onClick={() => select(card)}>
                {t('removeCard')}
              </Button>
            </div>
          </article>
        })}
      </div>
    </section>}

    {list.status === 'ready' && <section className="hub-payment-guide">
      <div className="hub-payment-guide-heading">
        <div><h2>{t('addSavedCard')}</h2><p>{t('savedCardsInfo')}</p></div>
        <button type="button" className="hub-payment-guide-toggle" aria-label={t('howToSaveCard')}
          aria-expanded={guideOpen} aria-controls="hub-payment-guide-body" onClick={() => setGuideOpen(open => !open)}>?</button>
      </div>
      <div id="hub-payment-guide-body" className="hub-payment-guide-body" data-open={guideOpen} inert={!guideOpen} aria-hidden={!guideOpen}>
        <div className="hub-payment-guide-clip"><div className="hub-payment-guide-content"><ol>
          {[
            {
              icon: <ShoppingCartIcon />,
              example: <><ShoppingCartIcon /><b>{t('saveCardBasketExample')}</b><span className="hub-payment-example-price">· <bdi dir="ltr">95.00 EGP</bdi></span></>,
            },
            {
              icon: <PaymentGuideIcon kind="save" />,
              example: <><span className="hub-payment-example-check" aria-hidden="true">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m2.5 8.5 3.4 3.4 7.6-7.6" />
                </svg>
              </span>{t('saveCardExample')}</>,
            },
            {
              icon: <PaymentGuideIcon kind="kiosk" />,
              example: <><PaymentGuideIcon kind="card" /><b>{t('saveCardPaymentExample', { card: 'Visa •• 4242' })}</b></>,
            },
          ].map(({ icon, example }, index) => {
            const step = index + 1
            return <li key={step}>
              <span className="hub-payment-step" aria-hidden="true">{step}</span>
              <strong className="hub-payment-step-heading">{icon}{t(`saveCardStep${step}`)}</strong>
              <p>{t(`saveCardStep${step}Description`)}</p>
              <span className="hub-payment-step-example">{example}</span>
            </li>
          })}
        </ol><Link className="have-button have-button--primary" to="/browse"><ShoppingCartIcon />{t('browseMedicines')}</Link></div></div>
      </div>
    </section>}

    <aside className="hub-payment-privacy"><ShieldCheckIcon /><div><strong>{t('cardsWithProvider')}</strong><p>{t('cardPrivacyDetails')}</p></div></aside>
    {selected && <CatalogueModal title={t('removeCard')} close={pending ? undefined : () => select(null)}>
      <p>{t('removeCardConfirm', { digits: selected.last_four })}</p>
      <div className="hub-payment-confirm">
        <Button type="button" disabled={pending} onClick={() => select(null)}>{t('keepSavedCard')}</Button>
        <Button type="button" variant="danger" pending={pending} onClick={() => void confirmRemoval()}>{t('removeCard')}</Button>
      </div>
    </CatalogueModal>}
  </section>
}
