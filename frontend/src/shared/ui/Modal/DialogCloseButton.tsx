import type { ComponentProps } from 'react'
import { X } from 'lucide-react'
import styles from './DialogCloseButton.module.scss'

export function DialogCloseButton({
  className,
  'aria-label': label = 'Закрыть',
  ...props
}: Omit<ComponentProps<'button'>, 'type' | 'children'>) {
  return (
    <button
      {...props}
      type="button"
      className={[styles.close, className].filter(Boolean).join(' ')}
      aria-label={label}
    >
      <X size={20} aria-hidden="true" />
    </button>
  )
}
