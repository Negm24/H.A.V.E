import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from '../i18n'
import { BusyButton } from '../ui/button'
import { CrackedMark } from './Marks'
import messages from './errors.json'
import './error-page.css'

export function RefreshFailure({ failed, pending, retry, area = 'screen' }: {
  failed: boolean; pending: boolean; retry: () => void; area?: keyof typeof messages.en.refreshTitles
}) {
  const { i18n } = useTranslation()
  const copy = messages[i18n.language === 'ar' ? 'ar' : 'en']
  const title = useId(), description = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLElement | null>(null)
  const shown = useRef(false)
  const [open, setOpen] = useState(false)

  const dismiss = () => {
    dialog.current?.close()
    setOpen(false)
    opener.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    const surface = dialog.current
    if (!failed && !pending) {
      if (surface?.open) dismiss()
      shown.current = false
      return
    }
    if (!failed || !surface || shown.current) return
    shown.current = true
    // Several dashboard reads may fail together. Keep one modal in front of
    // the user and leave the other retry actions next to their sections.
    if (surface.closest('details:not([open])') || document.querySelector('.have-refresh-dialog[open]')) return
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    surface.showModal()
    surface.querySelector<HTMLButtonElement>('.have-error-action')?.focus()
    setOpen(true)
  }, [failed, pending])

  const mark = <div className="have-error-art" aria-hidden="true">
    <span className="have-error-mark"><CrackedMark size={144} animated title="" /></span>
    <span className="have-error-mark have-error-mark-dark"><CrackedMark size={144} animated theme="dark" title="" /></span>
  </div>
  return <>
    {failed && !open && <div className="have-stale-details">
      <span>{copy.stale}</span>
      <BusyButton className="have-refresh-retry-link" pending={pending} onClick={retry}>{copy.retry}</BusyButton>
    </div>}
    <dialog className="have-refresh-dialog" ref={dialog} aria-labelledby={title} aria-describedby={description}
      onCancel={event => { event.preventDefault(); dismiss() }}>
      <section className="have-error-card">
        <button type="button" className="have-refresh-close" aria-label={copy.dismiss} onClick={dismiss}><span aria-hidden="true">×</span></button>
        {open && mark}
        <h2 id={title}>{copy.refreshTitles[area]}</h2>
        <p id={description}>{copy.stale}</p>
        <BusyButton className="have-error-action" pending={pending} autoFocus onClick={retry}>{copy.retry}</BusyButton>
      </section>
    </dialog>
  </>
}
