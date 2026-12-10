import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { X } from 'lucide-react'
import { Button } from './Button'
import {
  finishActionDialog,
  getActionDialog,
  subscribeToActionDialog,
} from './actionDialogs'
import styles from './ActionDialogViewport.module.scss'

export function ActionDialogViewport() {
  const action = useSyncExternalStore(subscribeToActionDialog, getActionDialog)
  return action && <ActionDialog key={action.id} action={action} />
}

function ActionDialog({
  action,
}: {
  action: NonNullable<ReturnType<typeof getActionDialog>>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [value, setValue] = useState(action.initialValue ?? '')
  const showInput = action.initialValue !== undefined
  const close = () => finishActionDialog(action.id, null)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  return (
    <dialog
      className={styles.dialog}
      ref={dialog}
      aria-label={action.title}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault()
          if (!showInput || value.trim())
            finishActionDialog(action.id, value.trim())
        }}
      >
        <header className={styles.header}>
          <h2>{action.title}</h2>
          <button
            type="button"
            className={styles.close}
            aria-label="Закрыть"
            onClick={close}
          >
            <X size={16} />
          </button>
        </header>
        {action.description && <p>{action.description}</p>}
        {showInput && (
          <label className={styles.field}>
            Название пространства
            <input
              autoFocus
              value={value}
              maxLength={200}
              onChange={(event) => setValue(event.target.value)}
            />
          </label>
        )}
        <footer className={styles.footer}>
          <Button
            type="button"
            variant="secondary"
            onClick={close}
            autoFocus={!showInput}
          >
            Отмена
          </Button>
          <Button type="submit" disabled={showInput && !value.trim()}>
            {action.confirmLabel}
          </Button>
        </footer>
      </form>
    </dialog>
  )
}
