import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { DialogCloseButton } from './DialogCloseButton'
import styles from './Modal.module.scss'

interface ModalProps {
  isOpen: boolean
  title: string
  onClose?: () => void
  children: ReactNode
  className?: string
  overlayClassName?: string
  showClose?: boolean
  closeDisabled?: boolean
  closeLabel?: string
  headerActions?: ReactNode
}

export function Modal({
  isOpen,
  title,
  onClose,
  children,
  className,
  overlayClassName,
  showClose = false,
  closeDisabled,
  closeLabel,
  headerActions,
}: ModalProps) {
  const modal = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      const dialogs = document.querySelectorAll('[data-studyhub-modal]')
      if (
        event.key === 'Escape' &&
        onClose &&
        !document.querySelector('dialog:modal') &&
        dialogs[dialogs.length - 1] === modal.current
      ) {
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  return createPortal(
    <div
      className={`${styles.overlay} ${overlayClassName ?? ''}`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose?.()
        }
      }}
    >
      <div
        className={`${styles.modal} ${className ?? ''}`}
        ref={modal}
        data-studyhub-modal
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        {showClose ? (
          <header className={styles.header}>
            <h2>{title}</h2>
            <div className={styles.headerActions}>
              {headerActions}
              <DialogCloseButton
                onClick={onClose}
                disabled={closeDisabled || !onClose}
                aria-label={closeLabel}
              />
            </div>
          </header>
        ) : (
          <h2 className={styles.title}>{title}</h2>
        )}
        {children}
      </div>
    </div>,
    document.body
  )
}
