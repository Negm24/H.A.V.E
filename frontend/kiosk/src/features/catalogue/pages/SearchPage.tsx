import { useLocation, useNavigate } from 'react-router-dom'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from '@have/shared/i18n'
import { Button, ImagePlaceholder, StockBadge } from '@have/shared/ui/controls'
import { KeyboardIcon, SearchIcon, XIcon } from '@have/shared/ui/icons'
import { useCatalogue } from '../hooks/use-catalogue'
import { matches } from '../services/discovery'
import { CatalogueFrame } from '../components/CatalogueFrame'
import { SearchKeyboard } from '../components/SearchKeyboard'
import { QuantityControl } from '../../cart/components/QuantityControl'
import { useScrollPosition } from '../hooks/use-scroll-position'

function Highlight({ text, query }: { text: string; query: string }) {
  const index = text.toLocaleLowerCase().indexOf(query.trim().toLocaleLowerCase())
  if (!query.trim() || index < 0) return <>{text}</>
  return <>{text.slice(0, index)}<mark>{text.slice(index, index + query.trim().length)}</mark>{text.slice(index + query.trim().length)}</>
}
export function SearchPage() {
  const { t, i18n } = useTranslation('catalogue')
  const { products, searchText: query, setSearchText } = useCatalogue()
  const navigate = useNavigate(), location = useLocation()
  const results = products.filter(product => matches(product, query))
  const scroll = useScrollPosition('search')
  const [keyboardOpen, setKeyboardOpen] = useState(true)
  const field = useRef<HTMLInputElement>(null)
  const clear = useRef<HTMLButtonElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const drawer = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!keyboardOpen) return
    const dismiss = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Node) || field.current === target || clear.current?.contains(target)
        || toggle.current?.contains(target) || drawer.current?.contains(target)) return
      setKeyboardOpen(false)
    }
    // Wait for the click so collapsing the drawer cannot move a result under a tap.
    document.addEventListener('click', dismiss, true)
    return () => document.removeEventListener('click', dismiss, true)
  }, [keyboardOpen])
  const change = (text: string) => setSearchText(text.slice(0, 100))
  return <CatalogueFrame title={t('search')} back={location.state?.from?.startsWith('/browse') ? location.state.from : '/browse'} search={false}>
    <div className="search-page">
      <div className="catalogue-search">
        <SearchIcon />
        <input ref={field} autoFocus aria-label={t('search')} placeholder={t('searchPlaceholder')} value={query} maxLength={100} onClick={() => setKeyboardOpen(true)} onChange={e => change(e.target.value)} />
        <Button ref={clear} className="search-clear" aria-label={t('clearSearch')} onClick={() => { change(''); field.current?.focus() }}><XIcon /></Button>
        <Button ref={toggle} className="search-keyboard-toggle" aria-controls="terminal-search-keyboard" aria-expanded={keyboardOpen}
          aria-label={t(keyboardOpen ? 'hideKeyboard' : 'showKeyboard')} onClick={() => setKeyboardOpen(open => !open)}><KeyboardIcon /></Button>
      </div>
      <div className="search-count" aria-live="polite">{t('matches', { count: results.length })}</div>
      <div className="search-results catalogue-scroll" {...scroll}>{results.map(product => <article className="search-result" key={product.id}>
        <button className="search-result-open" onClick={() => navigate(`/browse/products/${product.id}`, { state: { from: location.pathname + location.search } })}><ImagePlaceholder src={product.image_url} label={t('image')} /><div><strong><Highlight text={i18n.language === 'ar' ? product.name_ar : product.name_en} query={query} /> <bdi>{product.strength}</bdi></strong><span>{product.pack_description}</span></div></button>
        <StockBadge quantity={product.stock_quantity} label={product.stock_quantity ? t('left', { count: product.stock_quantity }) : t('outOfStock')} /><b>{product.price} {t('currency')}</b><QuantityControl product={product} />
      </article>)}{!results.length && <p className="catalogue-empty">{t('noMatches')}</p>}</div>
      <div ref={drawer} id="terminal-search-keyboard" className="search-keyboard-drawer" data-open={keyboardOpen} inert={!keyboardOpen}>
        <div><SearchKeyboard value={query} change={change} /></div>
      </div>
    </div>
  </CatalogueFrame>
}
