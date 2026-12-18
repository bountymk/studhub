import type { ComponentProps } from 'react'
import { X } from 'lucide-react'
import styles from './DialogCloseButton.module.scss'

export function DialogCloseButton({
  className,
  boxed = false,
  'aria-label': label = 'Закрыть',
  ...props
}: Omit<ComponentProps<'button'>, 'type' | 'children'> & { boxed?: boolean }) {
  return (
    <button
      {...props}
      type="button"
      className={[styles.close, boxed && styles.boxed, className]
        .filter(Boolean)
        .join(' ')}
      aria-label={label}
    >
      <X size={20} aria-hidden="true" />
    </button>
  )
}
