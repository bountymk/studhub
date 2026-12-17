import { useState, useMemo, useEffect } from 'react'
import { Globe, Search, X } from 'lucide-react'
import {
  getPublicSpaces,
  type SpaceDto,
  type SubjectDto,
} from '@/shared/api/spaces'
import { getMaterials } from '@/shared/api/materials'
import { subjectLook } from '@/shared/subjects'
import { SearchEmptyState } from '@/shared/ui/SearchEmptyState'
import { useErrorToast } from '@/shared/ui/errorNoticeEvents'
import { SpacePreview } from '@/shared/ui/SpacePreview'
import styles from './AddPublicSpace.module.scss'

interface AddPublicSpaceProps {
  isOpen: boolean
  subjects: SubjectDto[]
  // уже есть в списке пользователя: свои и те, на которые он подписан
  hiddenIds: string[]
  onClose: () => void
}

export function AddPublicSpace({
  isOpen,
  subjects,
  hiddenIds,
  onClose,
}: AddPublicSpaceProps) {
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState('Все')
  const [publicSpaces, setPublicSpaces] = useState<
    (SpaceDto & { files: number })[]
  >([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<SpaceDto | null>(null)
  useErrorToast(
    isOpen ? error : null,
    'Не удалось загрузить публичные пространства'
  )

  useEffect(() => {
    if (!isOpen) return
    let active = true
    getPublicSpaces()
      .then((spaces) =>
        Promise.all(
          spaces.map(async (space) => ({
            ...space,
            files: (await getMaterials(space.id)).length,
          }))
        )
      )
      .then((spaces) => {
        if (active) setPublicSpaces(spaces)
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Ошибка')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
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

  function closePreview() {
    setPreview(null)
    onClose()
  }

  const showEmptyResults = !loading && !error && filteredSpaces.length === 0
  const statusText = loading ? 'Загрузка…' : error

  if (!isOpen) return null

  return (
    <>
      <div
        hidden={Boolean(preview)}
        className={styles.overlay}
        onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      >
        <section
          className={`${styles.modal} ${showEmptyResults ? styles.emptyModal : ''}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="public-space-title"
        >
          <header className={styles.header}>
            <h2 id="public-space-title">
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
                    data-subject={
                      filter === 'Все' ? undefined : subjectLook(filter).theme
                    }
                    aria-pressed={activeFilter === filter}
                    className={`${styles.filter} ${activeFilter === filter ? styles.filterActive : ''}`}
                    onClick={() => setActiveFilter(filter)}
                  >
                    {filter}
                  </button>
                ))}
              </div>
            </div>

            {showEmptyResults ? (
              <div className={styles.emptyList}>
                <SearchEmptyState description="Публичные пространства по выбранному предмету не найдены" />
              </div>
            ) : (
              <div className={styles.list}>
                <h3 className={styles.listTitle}>Доступные пространства</h3>

                {filteredSpaces.map((space) => (
                  <div
                    key={space.id}
                    className={`${styles.card} ${styles[space.theme]}`}
                  >
                    <button
                      type="button"
                      className={styles.cardPreview}
                      aria-label={`Предпросмотр пространства ${space.title}`}
                      onClick={() => setPreview(space)}
                    />
                    <div className={styles.cardInfo}>
                      <p className={styles.cardTitle}>
                        {space.title}
                        <span className={styles.subjectTag}>
                          {space.subject}
                        </span>
                      </p>
                      {/* автора и счётчиков пока нет в API */}
                      <span className={styles.cardMeta}>Автор: —</span>
                      <span className={styles.cardDetails}>
                        {space.files} файла, — тестов, — выжимки
                      </span>
                    </div>

                    <button
                      type="button"
                      className={styles.addButton}
                      onClick={() => setPreview(space)}
                    >
                      Добавить к себе
                    </button>
                  </div>
                ))}

                {statusText && (
                  <p className={styles.empty} role="status">
                    {statusText}
                  </p>
                )}
              </div>
            )}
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
      {preview && (
        <SpacePreview
          key={preview.id}
          space={preview}
          subject={subjectNames.get(preview.subject_id)}
          canSubscribe
          onBack={() => setPreview(null)}
          onClose={closePreview}
          onSubscribed={closePreview}
        />
      )}
    </>
  )
}
