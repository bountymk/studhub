import { useState, useMemo } from 'react'
import { Globe, Search, X } from 'lucide-react'
import { publicSpaces, type PublicSpace } from '@/data/publicSpaces'
import styles from './AddPublicSpace.module.scss'

interface AddPublicSpaceProps {
  isOpen: boolean
  onClose: () => void
  onAdd: (space: PublicSpace) => void
}

const filters = [
  'Все',
  'Математика',
  'Компьютерные науки',
  'Биология',
  'Физика',
  'Английский язык',
]

export function AddPublicSpace({
  isOpen,
  onClose,
  onAdd,
}: AddPublicSpaceProps) {
  const [search, setSearch] = useState('')
  const [activeFilter, setActiveFilter] = useState('Все')

  const filteredSpaces = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('ru')

    return publicSpaces.filter((space) => {
      const matchesFilter =
        activeFilter === 'Все' || space.subject === activeFilter

      const matchesSearch =
        !normalizedSearch ||
        space.title.toLocaleLowerCase('ru').includes(normalizedSearch) ||
        space.author.toLocaleLowerCase('ru').includes(normalizedSearch) ||
        space.subject.toLocaleLowerCase('ru').includes(normalizedSearch)

      return matchesFilter && matchesSearch
    })
  }, [search, activeFilter])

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
                  <span className={styles.cardMeta}>Автор: {space.author}</span>
                  <span className={styles.cardDetails}>
                    {space.files} файла, {space.tests} тестов, {space.summaries}{' '}
                    выжимки
                  </span>
                </div>

                <button
                  type="button"
                  className={styles.addButton}
                  onClick={() => {
                    onAdd(space)
                    onClose() // Закрываем модалку после добавления
                  }}
                >
                  Добавить к себе
                </button>
              </div>
            ))}

            {filteredSpaces.length === 0 && (
              <p className={styles.empty}>Ничего не найдено.</p>
            )}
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
