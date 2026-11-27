import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Globe } from 'lucide-react'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { Header } from '@/components/Header/Header'
import { SubjectCard } from '@/components/SubjectCard/SubjectCard'
import type { Subject } from '@/data/dashboard'
import {
  createSpace,
  deleteSpace,
  subscribe,
  unsubscribe,
  updateSpace,
  type SpaceCreateDto,
  type SpaceDto,
} from '@/shared/api/spaces'
import { subjectLook } from '@/shared/subjects'
import { useWorkspaceData } from '@/shared/useWorkspaceData'
import { SearchEmptyIcon } from '@/shared/ui/SearchEmptyIcon'
import { notifyDataChanged } from '@/shared/api/materials'
import { CreateSpace } from './CreateSpace'
import { AddPublicSpace } from './AddPublicSpace/AddPublicSpace'
import styles from './SpacesPage.module.scss'

function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'Что-то пошло не так'
}

export function SpacesPage() {
  const navigate = useNavigate()

  const [search, setSearch] = useState('')
  const [isCreateModalOpen, setIsCreateModalOpen] =
    useState(false)
  const [isAddPublicModalOpen, setIsAddPublicModalOpen] =
    useState(false)

  const {
    spaces,
    subjects,
    loading,
    error: loadError,
  } = useWorkspaceData()

  const [actionError, setActionError] = useState('')

  const subjectNames = useMemo(
    () =>
      new Map(
        subjects.map((subject) => [
          subject.id,
          subject.name,
        ]),
      ),
    [subjects],
  )

  const cards = useMemo(() => {
    const normalizedSearch = search
      .trim()
      .toLocaleLowerCase('ru')

    const visible = normalizedSearch
      ? spaces.filter((space) =>
        space.title
          .toLocaleLowerCase('ru')
          .includes(normalizedSearch),
      )
      : spaces

    const sorted = [...visible].sort((a, b) =>
      a.created_at.localeCompare(b.created_at),
    )

    return sorted.map((space): Subject => {
      const look = subjectLook(
        subjectNames.get(space.subject_id),
      )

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

  const statusText = loading
    ? 'Загрузка…'
    : loadError ||
    actionError ||
    (cards.length === 0
      ? 'Пространства не найдены.'
      : '')

  // Не делаем дополнительный GET /spaces/:id перед переходом.
  function handleOpenSubject(subject: Subject) {
    navigate(`/spaces/${encodeURIComponent(subject.id)}`)
  }

  async function handleCreateSpace(data: SpaceCreateDto) {
    try {
      await createSpace(data)
      notifyDataChanged()
    } catch (error) {
      setActionError(errorText(error))
      throw error
    }
  }

  async function handleAddPublicSpace(space: SpaceDto) {
    try {
      await subscribe(space.id)
      notifyDataChanged()
    } catch (error) {
      setActionError(errorText(error))
      throw error
    }
  }

  async function handleDeleteSpace(id: string) {
    const space = spaces.find(
      (item) => item.id === id,
    )

    if (!space) return

    const confirmText = space.isOwn
      ? 'Вы уверены, что хотите удалить это пространство?'
      : 'Вы уверены, что хотите отписаться от этого пространства?'

    if (!window.confirm(confirmText)) return

    setActionError('')

    try {
      await (
        space.isOwn
          ? deleteSpace(id)
          : unsubscribe(id)
      )

      notifyDataChanged()
    } catch (error) {
      setActionError(errorText(error))
    }
  }

  async function handleRenameSpace(
    id: string,
    newTitle: string,
  ) {
    const space = spaces.find(
      (item) => item.id === id,
    )

    if (!space) return

    setActionError('')

    if (!space.isOwn) {
      setActionError(
        'Переименовать можно только своё пространство',
      )
      return
    }

    try {
      await updateSpace(id, {
        title: newTitle,
      })

      notifyDataChanged()
    } catch (error) {
      setActionError(errorText(error))
    }
  }

  return (
    <div className={styles.dashboard}>
      <Sidebar />

      <main className={styles.main}>
        <Header
          search={search}
          onSearchChange={setSearch}
        />

        <div className={styles.content}>
          <h1 className={styles.sectionTitle}>
            Ваши предметные пространства
          </h1>

          <div className={styles.grid}>
            <button
              type="button"
              className={styles.actionCard}
              onClick={() =>
                setIsCreateModalOpen(true)
              }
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
              onClick={() =>
                setIsAddPublicModalOpen(true)
              }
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

          {statusText && (
            <p className={styles.empty}>
              {search.trim() && !loading && !loadError && !actionError && (
                <SearchEmptyIcon />
              )}
              {statusText}
            </p>
          )}
        </div>
      </main>

      <CreateSpace
        key={String(isCreateModalOpen)}
        isOpen={isCreateModalOpen}
        subjects={subjects}
        onClose={() =>
          setIsCreateModalOpen(false)
        }
        onCreate={handleCreateSpace}
      />

      <AddPublicSpace
        key={`public-${isAddPublicModalOpen}`}
        isOpen={isAddPublicModalOpen}
        subjects={subjects}
        hiddenIds={spaces.map((space) => space.id)}
        onClose={() =>
          setIsAddPublicModalOpen(false)
        }
        onAdd={handleAddPublicSpace}
      />
    </div>
  )
}
