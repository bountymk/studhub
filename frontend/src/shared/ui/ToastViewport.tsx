import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'
import { Check, Info, TriangleAlert, X } from 'lucide-react'
import {
  dismissToast,
  getToasts,
  subscribeToToasts,
  toastDurations,
} from './toasts'
import styles from './ToastViewport.module.scss'

const visibleLimit = 3
const icons = { success: Check, error: X, warning: TriangleAlert, info: Info }

export function ToastViewport() {
  const items = useSyncExternalStore(subscribeToToasts, getToasts)
  const [host] = useState(() => {
    const element = document.createElement('div')
    element.className = styles.viewport
    if (typeof element.showPopover === 'function') {
      element.setAttribute('popover', 'manual')
    }
    return element
  })

  useEffect(() => {
    const supportsPopover = host.hasAttribute('popover')

    function placeHost() {
      // Toasts must stay interactive when a native modal makes the rest of the page inert.
      const dialog = Array.from(document.querySelectorAll('dialog:modal')).at(
        -1
      )
      const parent = dialog ?? document.body
      if (host.parentElement === parent) return

      if (supportsPopover && host.matches(':popover-open')) host.hidePopover()
      parent.append(host)
      if (supportsPopover) host.showPopover()
    }

    placeHost()
    const observer = new MutationObserver((changes) => {
      if (
        !host.isConnected ||
        changes.some(
          (change) =>
            change.type === 'attributes' &&
            change.target instanceof HTMLDialogElement
        )
      )
        placeHost()
    })
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: ['open'],
    })

    return () => {
      observer.disconnect()
      host.remove()
    }
  }, [host])

  return createPortal(
    items
      .slice(0, visibleLimit)
      .map((item) => <ToastCard key={item.id} item={item} />),
    host
  )
}

function ToastCard({ item }: { item: ReturnType<typeof getToasts>[number] }) {
  const duration = toastDurations[item.tone]
  const remaining = useRef<number>(duration)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const paused = hovered || focused
  const Icon = icons[item.tone]

  useEffect(() => {
    if (paused) return
    const started = performance.now()
    const timer = window.setTimeout(
      () => dismissToast(item.id),
      remaining.current
    )
    return () => {
      window.clearTimeout(timer)
      remaining.current = Math.max(
        0,
        remaining.current - (performance.now() - started)
      )
    }
  }, [item.id, paused])

  return (
    <div
      className={styles.card}
      data-tone={item.tone}
      data-paused={paused}
      style={{ '--toast-duration': `${duration}ms` } as CSSProperties}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setFocused(false)
      }}
    >
      <span className={styles.icon}>
        <Icon size={16} aria-hidden="true" />
      </span>
      <div className={styles.body}>
        <div role={item.tone === 'error' ? 'alert' : 'status'}>
          <strong>{item.title}</strong>
          {item.description && <p>{item.description}</p>}
        </div>
        {item.action && (
          <button
            type="button"
            className={styles.action}
            onClick={() => {
              dismissToast(item.id)
              item.action?.onClick()
            }}
          >
            {item.action.label}
          </button>
        )}
      </div>
      <button
        type="button"
        className={styles.close}
        aria-label={`Закрыть уведомление «${item.title}»`}
        onClick={() => dismissToast(item.id)}
      >
        <X size={16} aria-hidden="true" />
      </button>
      <span className={styles.progress} aria-hidden="true" />
    </div>
  )
}
