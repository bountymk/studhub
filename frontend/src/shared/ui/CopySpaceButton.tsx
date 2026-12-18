import { useId, useLayoutEffect, useRef, type RefObject } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { getSubjects } from '@/shared/api/spaces'
import { SpaceLabel } from './SpaceLabel'
import type { SpaceDto } from '@/shared/api/spaces'
import { ownSpacesQueryOptions } from '@/shared/workspaceQueries'
import { useSession } from '@/shared/auth/useSession'
import { useErrorToast } from './errorNoticeEvents'
import styles from './Preview.module.scss'
import menuStyles from './SpaceMenu.module.scss'

interface CopySpaceButtonProps {
  label: string
  sourceId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onSelect: (destination: SpaceDto) => void
  disabled?: boolean
  copyingTo?: string
}

export function CopySpaceButton({
  label,
  sourceId,
  open,
  onOpenChange,
  onSelect,
  disabled,
  copyingTo,
}: CopySpaceButtonProps) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)

  return (
    <div className={styles.copyPicker}>
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => onOpenChange(!open)}
      >
        {label}
      </button>
      {open && (
        <CopySpaceMenu
          id={id}
          trigger={trigger}
          sourceId={sourceId}
          onClose={() => onOpenChange(false)}
          onSelect={onSelect}
          copyingTo={copyingTo}
        />
      )}
    </div>
  )
}

function CopySpaceMenu({
  id,
  trigger,
  sourceId,
  onClose,
  onSelect,
  copyingTo,
}: Pick<CopySpaceButtonProps, 'sourceId' | 'onSelect' | 'copyingTo'> & {
  id: string
  trigger: RefObject<HTMLButtonElement | null>
  onClose: () => void
}) {
  const panel = useRef<HTMLDivElement>(null)
  const close = useRef(onClose)
  const { session } = useSession()
  const spaces = useQuery({
    ...ownSpacesQueryOptions(session?.user.id),
  })
  const subjects = useQuery({
    queryKey: ['subjects'],
    queryFn: ({ signal }) => getSubjects(signal),
  })
  useErrorToast(
    spaces.error,
    'Не удалось загрузить пространства для копирования'
  )
  const options = spaces.data?.filter((item) => item.id !== sourceId) ?? []

  useLayoutEffect(() => {
    close.current = onClose
  }, [onClose])

  useLayoutEffect(() => {
    const menu = panel.current
    const button = trigger.current
    if (!menu || !button) return

    function placeMenu() {
      if (!menu || !button) return
      const bounds = button.getBoundingClientRect()
      const gap = 6
      const margin = 8
      const width = document.documentElement.clientWidth
      const height = document.documentElement.clientHeight
      const below = height - bounds.bottom - gap
      const above = bounds.top - gap
      const left = Math.max(
        margin,
        Math.min(
          bounds.right - menu.offsetWidth,
          width - menu.offsetWidth - margin
        )
      )
      const top =
        below < menu.offsetHeight + margin && above > below
          ? bounds.top - menu.offsetHeight - gap
          : bounds.bottom + gap
      menu.style.left = `${left}px`
      const visibleTop = Math.max(
        margin,
        Math.min(top, height - menu.offsetHeight - margin)
      )
      menu.style.top = `${visibleTop}px`
    }

    function dismissOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !button?.contains(event.target) &&
        !menu?.contains(event.target)
      ) {
        close.current()
      }
    }

    function dismissWithEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      close.current()
      button?.focus({ preventScroll: true })
    }

    menu.showPopover?.()
    placeMenu()
    const observer = new ResizeObserver(placeMenu)
    observer.observe(menu)
    observer.observe(button)
    window.addEventListener('resize', placeMenu)
    window.addEventListener('scroll', placeMenu, true)
    document.addEventListener('pointerdown', dismissOutside, true)
    document.addEventListener('keydown', dismissWithEscape, true)
    return () => {
      if (menu.matches(':popover-open')) menu.hidePopover()
      observer.disconnect()
      window.removeEventListener('resize', placeMenu)
      window.removeEventListener('scroll', placeMenu, true)
      document.removeEventListener('pointerdown', dismissOutside, true)
      document.removeEventListener('keydown', dismissWithEscape, true)
    }
  }, [trigger])

  return (
    <div
      ref={panel}
      id={id}
      popover="manual"
      className={`${menuStyles.panel} ${styles.copyMenu}`}
      role="group"
      aria-label="Личные пространства"
    >
      {spaces.isPending && <p role="status">Загрузка пространств…</p>}
      {spaces.isLoadingError && (
        <p role="alert">
          Не удалось загрузить пространства.{' '}
          <button type="button" onClick={() => void spaces.refetch()}>
            Повторить
          </button>
        </p>
      )}
      {spaces.isSuccess && options.length === 0 && (
        <p>Нет доступных пространств для копирования</p>
      )}
      {options.map((space) => (
        <button
          type="button"
          key={space.id}
          className={menuStyles.option}
          disabled={Boolean(copyingTo)}
          onClick={() => {
            trigger.current?.focus({ preventScroll: true })
            onSelect(space)
          }}
        >
          <SpaceLabel
            title={space.title}
            subject={
              subjects.data?.find((subject) => subject.id === space.subject_id)
                ?.name
            }
          />
          {copyingTo === space.id ? (
            <small>Копируем…</small>
          ) : (
            <Plus className={menuStyles.plus} size={16} aria-hidden="true" />
          )}
        </button>
      ))}
    </div>
  )
}
