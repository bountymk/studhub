import { useState, useMemo } from 'react'
import { Plus, Globe } from 'lucide-react'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { Header } from '@/components/Header/Header'
import { SubjectCard } from '@/components/SubjectCard/SubjectCard'
import { subjects, type Subject } from '@/data/dashboard'
import { CreateSpace, type CreateSpaceData } from './CreateSpace'
import styles from './SpacesPage.module.scss'

export function SpacesPage() {
  const [search, setSearch] = useState('')
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)

  const filteredSubjects = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('ru')

    if (!normalizedSearch) return subjects

    return subjects.filter((subject) =>
      subject.title.toLocaleLowerCase('ru').includes(normalizedSearch)
    )
  }, [search])

  function handleOpenSubject(subject: Subject) {
    window.alert(`Открытие пространства «${subject.title}»`)
  }

  function handleCreateSpace(data: CreateSpaceData) {
    window.alert(
      `Пространство «${data.name}» создано!\n` +
        `Предмет: ${data.subject}\n` +
        `Тип: ${data.visibility === 'private' ? 'Приватное' : 'Публичное'}`
    )

    console.log('Новое пространство:', data)
  }

  return (
    <div className={styles.dashboard}>
      <Sidebar />

      <main className={styles.main}>
        <Header search={search} onSearchChange={setSearch} />

        <div className={styles.content}>
          <h1 className={styles.sectionTitle}>Ваши предметные пространства</h1>

          <div className={styles.grid}>
            <button
              type="button"
              className={styles.actionCard}
              onClick={() => setIsCreateModalOpen(true)}
            >
              <div className={styles.actionIcon}>
                <Plus size={24} />
              </div>

              <span className={styles.actionText}>
                Создать новое пространство
              </span>
            </button>

            <button
              type="button"
              className={styles.actionCard}
              onClick={() => {
                window.alert('Добавление публичного пространства')
              }}
            >
              <div className={styles.actionIcon}>
                <Globe size={24} />
              </div>

              <span className={styles.actionText}>
                Добавить публичное пространство
              </span>
            </button>

            {filteredSubjects.map((subject) => (
              <SubjectCard
                key={subject.id}
                subject={subject}
                onOpen={handleOpenSubject}
              />
            ))}
          </div>

          {filteredSubjects.length === 0 && (
            <p className={styles.empty}>Пространства не найдены.</p>
          )}
        </div>
      </main>

      <CreateSpace
        key={String(isCreateModalOpen)}
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onCreate={handleCreateSpace}
      />
    </div>
  )
}
