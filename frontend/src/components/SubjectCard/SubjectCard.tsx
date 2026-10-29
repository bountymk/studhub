import { useState, useRef, useEffect } from 'react'
import { MoreHorizontal, Trash2, Pencil } from 'lucide-react'
import type { Subject } from '../../data/dashboard'
import styles from './SubjectCard.module.scss'

interface SubjectCardProps {
  subject: Subject
  onOpen: (subject: Subject) => void
  onDelete?: (id: string) => void
  onRename?: (id: string, newTitle: string) => void
}

export function SubjectCard({
  subject,
  onOpen,
  onDelete,
  onRename,
}: SubjectCardProps) {
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const Icon = subject.icon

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
    if (onDelete) onDelete(subject.id)
    setIsMenuOpen(false)
  }

  function handleRename(e: React.MouseEvent) {
    e.stopPropagation()
    if (onRename) {
      const newTitle = window.prompt(
        'Введите новое название пространства:',
        subject.title
      )
      if (newTitle && newTitle.trim() !== '' && newTitle !== subject.title) {
        onRename(subject.id, newTitle.trim())
      }
    }
    setIsMenuOpen(false)
  }

  return (
    <article className={`${styles.card} ${styles[subject.theme]}`}>
      <button
        className={styles.cardMain}
        onClick={() => onOpen(subject)}
        aria-label={`Открыть пространство: ${subject.title}`}
      >
        <span className={styles.iconBox}>
          <Icon size={29} strokeWidth={1.9} />
        </span>
        <span className={styles.title}>{subject.title}</span>
      </button>

      <div className={styles.footer}>
        <span>
          {subject.filesCount} {subject.filesCount === 34 ? 'файла' : 'файлов'}
        </span>

        <span className={styles.actions}>
          <span className={styles.dot} />

          <div className={styles.menuWrapper} ref={menuRef}>
            <button
              className={styles.more}
              aria-label={`Действия для ${subject.title}`}
              title="Действия"
              onClick={(e) => {
                e.stopPropagation()
                setIsMenuOpen((prev) => !prev)
              }}
            >
              <MoreHorizontal size={17} />
            </button>

            {isMenuOpen && (
              <div className={styles.dropdown}>
                <button className={styles.dropdownItem} onClick={handleRename}>
                  <Pencil size={16} />
                  Переименовать
                </button>
                <button
                  className={`${styles.dropdownItem} ${styles.dropdownItemDanger}`}
                  onClick={handleDelete}
                >
                  <Trash2 size={16} />
                  {/* Логика: если isOwn !== false (то есть true или undefined) - "Удалить", иначе "Отписаться" */}
                  {subject.isOwn !== false
                    ? 'Удалить пространство'
                    : 'Отписаться'}
                </button>
              </div>
            )}
          </div>
        </span>
      </div>
    </article>
  )
}
