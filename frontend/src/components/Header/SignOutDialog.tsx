import { useEffect, useId, useRef } from 'react'
import { X } from 'lucide-react'
import styles from './SignOutDialog.module.scss'

interface SignOutDialogProps {
  isSigningOut: boolean
  onClose: () => void
  onConfirm: () => void
}

export function SignOutDialog({
  isSigningOut,
  onClose,
  onConfirm,
}: SignOutDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const element = dialog.current
    const trigger = document.activeElement
    element?.showModal()
    cancel.current?.focus()
    return () => {
      element?.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true })
      }
    }
  }, [])

  function close() {
    if (!isSigningOut) onClose()
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key !== 'Tab') return
        const buttons = Array.from(
          event.currentTarget.querySelectorAll<HTMLButtonElement>(
            'button:not(:disabled)'
          )
        )
        const first = buttons[0]
        const last = buttons.at(-1)
        if (!first) {
          event.preventDefault()
        } else if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last?.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }}
    >
      <header className={styles.header}>
        <h2 id={titleId}>Выйти из аккаунта?</h2>
        <button
          type="button"
          className={styles.close}
          aria-label="Закрыть подтверждение выхода"
          disabled={isSigningOut}
          onClick={close}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <div className={styles.body} id={descriptionId}>
        <p>Вы уверены, что хотите завершить текущую сессию?</p>
        <p>Для повторного входа потребуется ввести email и пароль.</p>
      </div>
      <footer className={styles.footer}>
        <button
          ref={cancel}
          type="button"
          className={styles.cancel}
          disabled={isSigningOut}
          onClick={close}
        >
          Отмена
        </button>
        <button
          type="button"
          className={styles.confirm}
          disabled={isSigningOut}
          onClick={onConfirm}
        >
          {isSigningOut ? 'Выходим…' : 'Выйти'}
        </button>
      </footer>
    </dialog>
  )
}
