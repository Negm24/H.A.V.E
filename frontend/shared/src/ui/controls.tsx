import { useEffect, useRef, type ReactNode } from 'react'
export { ImagePlaceholder, StockBadge } from './catalogue'
export { BusyButton, Button } from './button'

export function PersonIcon({ className }: { className?: string }) {
  return <svg className={className} width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <circle cx="12" cy="8" r="4" />
    <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
  </svg>
}

export function Alert({ children }: { children: ReactNode }) {
  return <div className="have-alert" role="alert">{children}</div>
}

export function Dialog({ title, children }: { title: string; children: ReactNode }) {
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    section.current?.querySelector<HTMLButtonElement>('button')?.focus()
    return () => previous?.focus()
  }, [])
  return <div className="have-dialog-backdrop"><section ref={section} className="have-dialog" role="alertdialog" aria-modal="true" aria-label={title} onKeyDown={event => {
    if (event.key !== 'Tab') return
    const buttons = section.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
    if (!buttons?.length) return
    const first = buttons[0]!, last = buttons[buttons.length - 1]!
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
  }}>
    <h2>{title}</h2>{children}
  </section></div>
}

export { LanguageFlag } from './language-flag'
