import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { Header } from '@/components/Header/Header'
import {
  catalogItems,
  catalogSubjects,
  type CatalogSubject,
} from '@/data/catalog'
import styles from './CatalogPage.module.scss'

type Filter = 'Все' | CatalogSubject

function getSubjectClass(subject: CatalogSubject) {
  switch (subject) {
    case 'Математика':
      return 'math'
    case 'Компьютерные науки':
      return 'computer'
    case 'Биология':
      return 'biology'
    case 'Физика':
      return 'physics'
    case 'Английский язык':
      return 'english'
  }
}

export function CatalogPage() {
  const [activeFilter, setActiveFilter] = useState<Filter>('Все')
  const [search, setSearch] = useState('')

  const filteredItems = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('ru')

    return catalogItems.filter((item) => {
      const matchesSubject =
        activeFilter === 'Все' || item.subject === activeFilter
      const matchesSearch =
        !normalizedSearch ||
        item.title.toLocaleLowerCase('ru').includes(normalizedSearch) ||
        item.author.toLocaleLowerCase('ru').includes(normalizedSearch)

      return matchesSubject && matchesSearch
    })
  }, [activeFilter, search])

  return (
    <div className={styles.dashboard}>
      <Sidebar />

      <main className={styles.main}>
        <Header search={search} onSearchChange={setSearch} />

        <div className={styles.content}>
          <h1 className={styles.sectionTitle}>Общий каталог</h1>

          <div className={styles.filters}>
            <button
              type="button"
              className={`${styles.filter} ${activeFilter === 'Все' ? styles.filterActive : ''}`}
              onClick={() => setActiveFilter('Все')}
            >
              Все
            </button>
            {catalogSubjects.map((subject) => (
              <button
                key={subject}
                type="button"
                className={`${styles.filter} ${styles[getSubjectClass(subject)]} ${activeFilter === subject ? styles.filterActive : ''}`}
                onClick={() => setActiveFilter(subject)}
              >
                {subject}
              </button>
            ))}
          </div>

          <div className={styles.list}>
            {filteredItems.map((item) => (
              <div key={item.id} className={styles.row}>
                <span
                  className={`${styles.format} ${styles[item.format.toLowerCase()]}`}
                >
                  {item.format}
                </span>

                <span className={styles.author}>{item.author}</span>

                <span className={styles.title}>{item.title}</span>

                <span
                  className={`${styles.subjectTag} ${styles[getSubjectClass(item.subject)]}`}
                >
                  {item.subject}
                </span>

                <span className={styles.pages}>{item.pages} страниц</span>

                <button
                  type="button"
                  className={styles.addButton}
                  title="Добавить себе"
                >
                  <Plus size={20} />
                </button>
              </div>
            ))}

            {filteredItems.length === 0 && (
              <p className={styles.empty}>Ничего не найдено.</p>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
