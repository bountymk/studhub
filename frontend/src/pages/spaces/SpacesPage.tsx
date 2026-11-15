import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Globe } from 'lucide-react'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { Header } from '@/components/Header/Header'
import { SubjectCard } from '@/components/SubjectCard/SubjectCard'
import type { Subject } from '@/data/dashboard'
import {
  createSpace,
  getSpace,
  deleteSpace,
  subscribe,
  unsubscribe,
  updateSpace,
  type SpaceCreateDto,
} from '@/shared/api/spaces'
import { subjectLook } from '@/shared/subjects'
import { useWorkspaceData } from '@/shared/useWorkspaceData'
import { notifyDataChanged } from '@/shared/api/materials'
import type { SpaceDto } from '@/shared/api/spaces'
import { CreateSpace } from './CreateSpace'
import { AddPublicSpace } from './AddPublicSpace/AddPublicSpace'
import styles from './SpacesPage.module.scss'

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Что-то пошло не так'
}

export function SpacesPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isAddPublicModalOpen, setIsAddPublicModalOpen] = useState(false)

  const { spaces, subjects, loading, error: loadError } = useWorkspaceData()
  const [actionError, setActionError] = useState('')

  const subjectNames = useMemo(
    () => new Map(subjects.map((s) => [s.id, s.name])),
    [subjects]
  )

  // Иконка, цвет и количество доступных материалов пространства.
  const cards = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('ru')

    const visible = normalizedSearch
      ? spaces.filter((space) =>
          space.title.toLocaleLowerCase('ru').includes(normalizedSearch)
        )
      : spaces

    // элемента выбора сортировки в вёрстке нет: сортируем по дате создания
    const sorted = [...visible].sort((a, b) =>
      a.created_at.localeCompare(b.created_at)
    )

    return sorted.map((space): Subject => {
      const look = subjectLook(subjectNames.get(space.subject_id))
      return {
        id: space.id,
        title: space.title,
        filesCount: space.filesCount,
        icon: look.icon,
        theme: look.theme,
        isOwn: space.isOwn,
      }
    })
  }, [search, spaces, subjectNames])

  // загрузка и ошибки выводятся в существующей строке под сеткой, без новых элементов
  const statusText = loading
    ? 'Загрузка…'
    : loadError ||
      actionError ||
      (cards.length === 0 ? 'Пространства не найдены.' : '')

  async function handleOpenSubject(subject: Subject) {
    try {
      if (subject.isOwn) await getSpace(subject.id)
      navigate(`/catalog?space_id=${encodeURIComponent(subject.id)}`)
    } catch (reason) {
      setActionError(errorText(reason))
    }
  }

  async function handleCreateSpace(data: SpaceCreateDto) {
    await createSpace(data)
    notifyDataChanged()
  }

  async function handleAddPublicSpace(space: SpaceDto) {
    await subscribe(space.id)
    notifyDataChanged()
  }

  async function handleDeleteSpace(id: string) {
    const space = spaces.find((s) => s.id === id)
    if (!space) return

    const confirmText = space.isOwn
      ? 'Вы уверены, что хотите удалить это пространство?'
      : 'Вы уверены, что хотите отписаться от этого пространства?'
    if (!window.confirm(confirmText)) return

    setActionError('')
    try {
      await (space.isOwn ? deleteSpace(id) : unsubscribe(id))
      notifyDataChanged()
    } catch (error) {
      setActionError(errorText(error))
    }
  }

  async function handleRenameSpace(id: string, newTitle: string) {
    const space = spaces.find((s) => s.id === id)
    if (!space) return

    setActionError('')
    if (!space.isOwn) {
      setActionError('Переименовать можно только своё пространство')
      return
    }
    try {
      await updateSpace(id, { title: newTitle })
      notifyDataChanged()
    } catch (error) {
      setActionError(errorText(error))
    }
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

            {cards.map((subject) => (
              <SubjectCard
                key={subject.id}
                subject={subject}
                onOpen={handleOpenSubject}
                onDelete={handleDeleteSpace}
                onRename={handleRenameSpace}
              />
            ))}
          </div>

          {statusText && <p className={styles.empty}>{statusText}</p>}
        </div>
      </main>

      <CreateSpace
        key={String(isCreateModalOpen)}
        isOpen={isCreateModalOpen}
        subjects={subjects}
        onClose={() => setIsCreateModalOpen(false)}
        onCreate={handleCreateSpace}
      />

      <AddPublicSpace
        key={`public-${isAddPublicModalOpen}`}
        isOpen={isAddPublicModalOpen}
        subjects={subjects}
        hiddenIds={spaces.map((s) => s.id)}
        onClose={() => setIsAddPublicModalOpen(false)}
        onAdd={handleAddPublicSpace}
      />
    </div>
  )
}
