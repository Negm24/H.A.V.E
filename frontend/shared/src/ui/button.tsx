import type { ComponentProps } from 'react'
import { LoadingIndicator } from '../brand'

type BusyButtonProps = ComponentProps<'button'> & { pending?: boolean }

export function BusyButton({ pending, children, disabled, className = '', ...props }: BusyButtonProps) {
  return <button {...props} disabled={disabled || pending} aria-busy={pending || props['aria-busy']} className={`${className}${pending ? ' have-button-pending' : ''}`}>
    {pending ? <>
      <span className="have-button-pending-label">{children}</span>
      <span className="have-button-pending-mark"><LoadingIndicator size={34} /></span>
    </> : children}
  </button>
}

export function Button({ variant = 'secondary', className = '', ...props }: BusyButtonProps & { variant?: 'primary' | 'secondary' | 'danger' }) {
  return <BusyButton {...props} className={`have-button have-button--${variant} ${className}`} />
}
