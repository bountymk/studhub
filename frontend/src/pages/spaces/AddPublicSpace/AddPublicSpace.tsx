import { useState, useMemo, useEffect } from 'react'
import { Globe, Search, X } from 'lucide-react'
import {
  getPublicSpaces,
  type SpaceDto,
  type SubjectDto,
} from '@/shared/api/spaces'
import { subjectLook } from '@/shared/subjects'
import styles from './AddPublicSpace.module.scss'

interface AddPublicSpaceProps {
  isOpen: boolean
  subjects: SubjectDto[]
  // уже есть в списке пользователя: свои и те, на которые он подписан
  hiddenIds: string[]
  onClose: () => void
  onAdd: (space: SpaceDto) => Promise<void>
}

export function AddPublicSpace({
  isOpen,
  subjects,
  hiddenIds,
  onClose,
  onAdd,
}: AddPublicSpaceProps) {
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState('Все')
  const [publicSpaces, setPublicSpaces] = useState<SpaceDto[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isOpen) return
    getPublicSpaces()
      .then(setPublicSpaces)
      .catch((err) => setError(err instanceof Error ? err.message : 'Ошибка'))
      .finally(() => setLoading(false))
  }, [isOpen])

  const filters = useMemo(
    () => ['Все', ...subjects.map((s) => s.name)],
    [subjects]
  )
  const subjectNames = useMemo(
    () => new Map(subjects.map((s) => [s.id, s.name])),
    [subjects]
  )

  const filteredSpaces = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('ru')
    const hidden = new Set(hiddenIds)

    return publicSpaces
      .filter((space) => !hidden.has(space.id))
      .map((space) => {
        const subject = subjectNames.get(space.subject_id) ?? ''
        return { ...space, subject, theme: subjectLook(subject).theme }
      })
      .filter((space) => {
        const matchesFilter =
          activeFilter === 'Все' || space.subject === activeFilter

        const matchesSearch =
          !normalizedSearch ||
          space.title.toLocaleLowerCase('ru').includes(normalizedSearch) ||
          space.subject.toLocaleLowerCase('ru').includes(normalizedSearch)

        return matchesFilter && matchesSearch
      })
  }, [search, activeFilter, publicSpaces, hiddenIds, subjectNames])

  async function handleAdd(space: SpaceDto) {
    setError('')
    try {
      await onAdd(space)
      onClose() // Закрываем модалку после добавления
    } catch (err) {
      // например 409: пространство уже в списке
      setError(err instanceof Error ? err.message : 'Не удалось добавить')
    }
  }

  // загрузка и ошибки выводятся в существующей строке «Ничего не найдено»
  const statusText = loading
    ? 'Загрузка…'
    : error || (filteredSpaces.length === 0 ? 'Ничего не найдено.' : '')

  if (!isOpen) return null

  return (
    <div
      className={styles.overlay}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <section className={styles.modal}>
        <header className={styles.header}>
          <h2>
            <Globe size={20} />
            Добавление публичного пространства
          </h2>
          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Закрыть"
          >
            <X size={20} />
          </button>
        </header>

        <div className={styles.content}>
          <div className={styles.filtersWrapper}>
            <div className={styles.search}>
              <Search size={18} />
              <input
                type="text"
                placeholder="Поиск по названию пространства или предмету..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <div className={styles.filters}>
              {filters.map((filter) => (
                <button
                  key={filter}
                  type="button"
                  className={`${styles.filter} ${activeFilter === filter ? styles.filterActive : ''}`}
                  onClick={() => setActiveFilter(filter)}
                >
                  {filter}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.list}>
            <h3 className={styles.listTitle}>Доступные пространства</h3>

            {filteredSpaces.map((space) => (
              <div
                key={space.id}
                className={`${styles.card} ${styles[space.theme]}`}
              >
                <div className={styles.cardInfo}>
                  <p className={styles.cardTitle}>
                    {space.title}
                    <span className={styles.subjectTag}>{space.subject}</span>
                  </p>
                  {/* автора и счётчиков пока нет в API */}
                  <span className={styles.cardMeta}>Автор: —</span>
                  <span className={styles.cardDetails}>
                    {0} файла, {0} тестов, {0} выжимки
                  </span>
                </div>

                <button
                  type="button"
                  className={styles.addButton}
                  onClick={() => handleAdd(space)}
                >
                  Добавить к себе
                </button>
              </div>
            ))}

            {statusText && <p className={styles.empty}>{statusText}</p>}
          </div>
        </div>

        <footer className={styles.footer}>
          <button
            type="button"
            className={styles.cancelButton}
            onClick={onClose}
          >
            Отмена
          </button>
        </footer>
      </section>
    </div>
  )
}
