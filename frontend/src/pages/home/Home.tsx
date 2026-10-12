import { useMemo, useState } from 'react'
import { Sidebar } from '../../components/Sidebar/Sidebar'
import { Header } from '../../components/Header/Header'
import { SubjectCard } from '../../components/SubjectCard/SubjectCard'
import { RecentSummaries } from '../../components/RecentSummaries/RecentSummaries'
import { subjects, summaries } from '../../data/dashboard'
import type { Subject, Summary } from '../../data/dashboard'
import styles from './Home.module.scss'

export function Home() {
  const [activePage, setActivePage] = useState('Главная')
  const [search, setSearch] = useState('')

  const normalizedSearch = search.trim().toLocaleLowerCase('ru')

  const filteredSubjects = useMemo(
    () =>
      subjects.filter((subject) =>
        subject.title.toLocaleLowerCase('ru').includes(normalizedSearch)
      ),
    [normalizedSearch]
  )

  const filteredSummaries = useMemo(
    () =>
      summaries.filter((item) =>
        [item.title, item.subtitle, item.subject, item.format].some((value) =>
          value.toLocaleLowerCase('ru').includes(normalizedSearch)
        )
      ),
    [normalizedSearch]
  )

  function handleOpenSubject(subject: Subject) {
    window.alert(`Открытие пространства «${subject.title}»`)
  }

  function handlePreview(item: Summary) {
    window.alert(`Просмотр выжимки «${item.title}»`)
  }

  function handleShare(item: Summary) {
    if (navigator.clipboard) {
      void navigator.clipboard
        .writeText(`${item.title}`)
        .then(() => window.alert('Название документа скопировано'))
        .catch(() => window.alert('Не удалось скопировать название'))
    } else {
      window.alert(`Документ: ${item.title}`)
    }
  }

  return (
    <div className={styles.dashboard}>
      <Sidebar activePage={activePage} onNavigate={setActivePage} />

      <main className={styles.main}>
        <Header search={search} onSearchChange={setSearch} />

        <div className={styles.content}>
          {activePage === 'Главная' ? (
            <>
              <section className={styles.subjectSection}>
                <h1 className={styles.sectionTitle}>
                  Ваши предметные пространства
                </h1>

                <div className={styles.subjectGrid}>
                  {filteredSubjects.map((subject) => (
                    <SubjectCard
                      key={subject.id}
                      subject={subject}
                      onOpen={handleOpenSubject}
                    />
                  ))}
                </div>

                {filteredSubjects.length === 0 && (
                  <p className={styles.empty}>
                    Предметные пространства не найдены.
                  </p>
                )}
              </section>

              <RecentSummaries
                items={filteredSummaries}
                onPreview={handlePreview}
                onShare={handleShare}
              />
            </>
          ) : (
            <section className={styles.placeholder}>
              <h1>{activePage}</h1>
              <p>Раздел «{activePage}» будет реализован отдельно.</p>

              <button onClick={() => setActivePage('Главная')}>
                Вернуться на главную
              </button>
            </section>
          )}
        </div>
      </main>
    </div>
  )
}
