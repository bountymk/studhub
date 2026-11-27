import { useEffect, useRef, useState } from 'react'
import { CircleAlert, Minus, X } from 'lucide-react'
import styles from './ErrorNotice.module.scss'
import { errorEvent, type Notice } from './errorNoticeEvents'

export function ErrorNotice() {
  const [notices, setNotices] = useState<Notice[]>([])
  const [minimized, setMinimized] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const notice = notices[0]

  useEffect(() => {
    const onError = (event: Event) => {
      const error = (event as CustomEvent<Notice>).detail
      setNotices((items) =>
        items.some(
          (item) => item.title === error.title && item.message === error.message
        )
          ? items
          : [...items, error]
      )
    }
    window.addEventListener(errorEvent, onError)
    return () => window.removeEventListener(errorEvent, onError)
  }, [])

  useEffect(() => {
    const element = dialog.current
    if (notice && !minimized) element?.showModal()
    else element?.close()
  }, [notice, minimized])

  function dismiss() {
    setNotices((items) => items.slice(1))
    setMinimized(false)
  }

  return (
    <>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="error-notice-title"
        onCancel={(event) => {
          event.preventDefault()
          dismiss()
        }}
      >
        {notice && (
          <>
            <header className={styles.header}>
              <CircleAlert
                className={styles.icon}
                size={22}
                aria-hidden="true"
              />
              <h2 id="error-notice-title">{notice.title ?? 'Ошибка'}</h2>
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Свернуть ошибку"
                onClick={() => setMinimized(true)}
              >
                <Minus size={18} />
              </button>
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Закрыть ошибку"
                onClick={dismiss}
              >
                <X size={18} />
              </button>
            </header>
            <p>{notice.message}</p>
          </>
        )}
      </dialog>
      {notice && minimized && (
        <button
          type="button"
          className={styles.minimized}
          onClick={() => setMinimized(false)}
        >
          <CircleAlert size={18} aria-hidden="true" />{' '}
          {notice.title ?? 'Ошибка'}
          {notices.length > 1 ? ` (${notices.length})` : ''}
        </button>
      )}
    </>
  )
}
