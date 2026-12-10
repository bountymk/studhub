import { useState, useRef, useEffect } from 'react'
import { MoreHorizontal, Trash2, Pencil, Monitor } from 'lucide-react'
import type { Subject } from '../../data/dashboard'
import { spaceFileCount } from '@/shared/subjects'
import { promptSpaceName } from '@/shared/ui/actionDialogs'
import styles from './SubjectCard.module.scss'

interface SubjectCardProps {
  subject: Subject
  variant?: 'dashboard'
  onOpen: (subject: Subject) => void
  onDelete?: (id: string) => void
  onRename?: (id: string, newTitle: string) => void
}

export function SubjectCard({
  subject,
  variant,
  onOpen,
  onDelete,
  onRename,
}: SubjectCardProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const isDashboard = variant === 'dashboard'
  const Icon = subject.icon
  const canRename = Boolean(onRename) && subject.isOwn !== false

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  function handleDelete(e: React.MouseEvent) {
    e.stopPropagation()
    menuRef.current?.querySelector('button')?.focus()
    if (onDelete) onDelete(subject.id)
    setIsMenuOpen(false)
  }

  async function handleRename(e: React.MouseEvent) {
    e.stopPropagation()
    menuRef.current?.querySelector('button')?.focus()
    setIsMenuOpen(false)
    if (onRename) {
      const newTitle = await promptSpaceName(subject.title, isDashboard)
      if (newTitle && newTitle !== subject.title) {
        onRename(subject.id, newTitle)
      }
    }
  }

  return (
    <article
      className={`${styles.card} ${styles[subject.theme]} ${isDashboard ? styles.dashboardCard : ''}`}
    >
      <button
        type="button"
        className={styles.cardMain}
        onClick={() => onOpen(subject)}
        aria-label={`Открыть пространство: ${subject.title}`}
      >
        <span className={styles.iconBox} aria-hidden="true">
          {isDashboard && subject.theme === 'english' ? (
            <span className={styles.letters}>A B</span>
          ) : isDashboard && Icon === Monitor ? (
            <span className={styles.computerIcon} />
          ) : (
            <Icon size={isDashboard ? 23 : 29} strokeWidth={1.9} />
          )}
        </span>
        <span className={styles.titleBox}>
          <span className={styles.title} title={subject.title}>
            {subject.title}
          </span>
        </span>
      </button>

      <div className={styles.footer}>
        <span>{spaceFileCount(subject.filesCount)}</span>

        <div className={styles.actions}>
          {variant !== 'dashboard' && <span className={styles.dot} />}

          <div
            className={styles.menuWrapper}
            ref={menuRef}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                setIsMenuOpen(false)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && isMenuOpen) {
                setIsMenuOpen(false)
                event.currentTarget.querySelector('button')?.focus()
              }
            }}
          >
            <button
              type="button"
              className={styles.more}
              aria-label={`Действия для ${subject.title}`}
              aria-expanded={isMenuOpen}
              title="Действия"
              onClick={(e) => {
                e.stopPropagation()
                setIsMenuOpen((prev) => !prev)
              }}
            >
              <MoreHorizontal size={isDashboard ? 28 : 17} aria-hidden="true" />
            </button>

            {isMenuOpen && (
              <div className={styles.dropdown}>
                {canRename && (
                  <button
                    type="button"
                    className={styles.dropdownItem}
                    onClick={handleRename}
                  >
                    <Pencil size={16} aria-hidden="true" />
                    Переименовать
                  </button>
                )}
                <button
                  type="button"
                  className={`${styles.dropdownItem} ${styles.dropdownItemDanger}`}
                  onClick={handleDelete}
                >
                  <Trash2 size={16} aria-hidden="true" />
                  {subject.isOwn === false
                    ? 'Отписаться'
                    : variant === 'dashboard'
                      ? 'Удалить'
                      : 'Удалить пространство'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}
