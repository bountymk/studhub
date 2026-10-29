import { useState, useMemo } from 'react'
import { Plus, Globe } from 'lucide-react'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { Header } from '@/components/Header/Header'
import { SubjectCard } from '@/components/SubjectCard/SubjectCard'
import { subjects, type Subject } from '@/data/dashboard'
import { type PublicSpace } from '@/data/publicSpaces'
import { CreateSpace, type CreateSpaceData } from './CreateSpace'
import { AddPublicSpace } from './AddPublicSpace/AddPublicSpace'
import styles from './SpacesPage.module.scss'

export function SpacesPage() {
  const [search, setSearch] = useState('')
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isAddPublicModalOpen, setIsAddPublicModalOpen] = useState(false)

  // Состояние для всех пространств
  const [allSpaces, setAllSpaces] = useState<Subject[]>(subjects)

  const filteredSubjects = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('ru')

    if (!normalizedSearch) return allSpaces

    return allSpaces.filter((subject) =>
      subject.title.toLocaleLowerCase('ru').includes(normalizedSearch)
    )
  }, [search, allSpaces])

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

  function handleAddPublicSpace(space: PublicSpace) {
    const isAlreadyAdded = allSpaces.some((s) => s.title === space.title)

    if (isAlreadyAdded) {
      window.alert('Это пространство уже добавлено!')
      return
    }

    const baseSubject = subjects.find((s) => s.title === space.subject)
    const IconToUse = baseSubject ? baseSubject.icon : Globe

    const newSubject: Subject = {
      id: Date.now().toString(),
      title: space.title,
      icon: IconToUse,
      filesCount: space.files,
      theme: space.theme as Subject['theme'],
      isOwn: false,
    }

    setAllSpaces((prev) => [...prev, newSubject])
  }

  function handleDeleteSpace(id: string) {
    const space = allSpaces.find((s) => s.id === id)
    const confirmText =
      space?.isOwn !== false
        ? 'Вы уверены, что хотите удалить это пространство?'
        : 'Вы уверены, что хотите отписаться от этого пространства?'

    if (window.confirm(confirmText)) {
      setAllSpaces((prev) => prev.filter((s) => s.id !== id))
    }
  }

  // Новая функция переименования
  function handleRenameSpace(id: string, newTitle: string) {
    setAllSpaces((prev) =>
      prev.map((space) =>
        space.id === id ? { ...space, title: newTitle } : space
      )
    )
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
              onClick={() => setIsAddPublicModalOpen(true)}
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
                onDelete={handleDeleteSpace}
                onRename={handleRenameSpace}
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

      <AddPublicSpace
        isOpen={isAddPublicModalOpen}
        onClose={() => setIsAddPublicModalOpen(false)}
        onAdd={handleAddPublicSpace}
      />
    </div>
  )
}
