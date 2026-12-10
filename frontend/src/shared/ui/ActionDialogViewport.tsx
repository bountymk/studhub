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
  const nameInput = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(action.initialValue ?? '')
  const showInput = action.initialValue !== undefined
  const spaceAction = showInput
    ? 'rename'
    : action.danger
      ? 'delete'
      : undefined
  const titleLength = value.trim().length
  const minLength = action.dashboard ? 2 : 1
  const maxLength = action.dashboard ? 80 : 200
  const valid =
    !action.confirmDisabled &&
    (!showInput || (titleLength >= minLength && titleLength <= maxLength))
  const close = () => finishActionDialog(action.id, null)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    if (action.dashboard) nameInput.current?.focus()
    return () => element?.close()
  }, [action.dashboard])

  return (
    <dialog
      className={styles.dialog}
      data-space-action={spaceAction}
      data-dashboard-dialog={action.dashboard || undefined}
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
          if (valid) finishActionDialog(action.id, value.trim())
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
            <X size={action.dashboard ? 22 : 16} aria-hidden="true" />
          </button>
        </header>
        {(action.description || action.details || showInput) && (
          <div className={styles.body}>
            {action.description && <p>{action.description}</p>}
            {action.details}
            {showInput && (
              <label className={styles.field}>
                Название пространства
                <input
                  ref={nameInput}
                  autoFocus
                  value={value}
                  maxLength={maxLength}
                  aria-describedby={
                    action.dashboard
                      ? `space-name-hint-${action.id}`
                      : undefined
                  }
                  onChange={(event) => setValue(event.target.value)}
                />
                {action.dashboard && (
                  <small id={`space-name-hint-${action.id}`}>
                    От 2 до 80 символов
                  </small>
                )}
              </label>
            )}
          </div>
        )}
        <footer className={styles.footer}>
          <Button
            type="button"
            variant="secondary"
            className={action.dashboard ? styles.cancel : undefined}
            onClick={close}
            autoFocus={!showInput}
          >
            Отмена
          </Button>
          <Button
            type="submit"
            className={
              action.danger
                ? styles.danger
                : showInput && action.dashboard
                  ? styles.save
                  : undefined
            }
            disabled={!valid}
          >
            {action.confirmLabel}
          </Button>
        </footer>
      </form>
    </dialog>
  )
}
