import { lazy, Suspense, useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Globe } from 'lucide-react'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { Header } from '@/components/Header/Header'
import { SubjectCard } from '@/components/SubjectCard/SubjectCard'
import { confirmSpaceRemoval } from '@/components/SubjectCard/confirmSpaceRemoval'
import type { Subject } from '@/data/dashboard'
import {
  createSpace,
  deleteSpace,
  unsubscribe,
  updateSpace,
  type SpaceCreateDto,
} from '@/shared/api/spaces'
import { subjectLook } from '@/shared/subjects'
import { useWorkspaceData } from '@/shared/useWorkspaceData'
import { SearchEmptyIcon } from '@/shared/ui/SearchEmptyIcon'
import { toast } from '@/shared/ui/toasts'
import { useErrorToast } from '@/shared/ui/errorNoticeEvents'
import { notifyDataChanged } from '@/shared/api/materials'
import styles from './SpacesPage.module.scss'

const CreateSpace = lazy(() =>
  import('./CreateSpace').then(({ CreateSpace }) => ({ default: CreateSpace }))
)
const AddPublicSpace = lazy(() =>
  import('./AddPublicSpace/AddPublicSpace').then(({ AddPublicSpace }) => ({
    default: AddPublicSpace,
  }))
)

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Что-то пошло не так'
}

export function SpacesPage() {
  const navigate = useNavigate()

  const [search, setSearch] = useState('')
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [isAddPublicModalOpen, setIsAddPublicModalOpen] = useState(false)

  const { spaces, subjects, loading, error: loadError } = useWorkspaceData()
  useErrorToast(loadError, 'Не удалось загрузить пространства')

  const subjectNames = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject.name])),
    [subjects]
  )

  const cards = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('ru')

    const visible = normalizedSearch
      ? spaces.filter((space) =>
          space.title.toLocaleLowerCase('ru').includes(normalizedSearch)
        )
      : spaces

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

  const statusText = loading
    ? 'Загрузка…'
    : loadError || (cards.length === 0 ? 'Пространства не найдены.' : '')

  // Не делаем дополнительный GET /spaces/:id перед переходом.
  function handleOpenSubject(subject: Subject) {
    navigate(
      subject.isOwn
        ? `/spaces/${encodeURIComponent(subject.id)}`
        : `/catalog?space_id=${encodeURIComponent(subject.id)}&preview=space`
    )
  }

  async function handleCreateSpace(data: SpaceCreateDto) {
    await createSpace(data)
    notifyDataChanged('spaces')
    toast.success('Пространство создано', { description: data.title })
  }

  async function handleDeleteSpace(id: string) {
    const space = spaces.find((item) => item.id === id)

    if (!space) return

    try {
      const confirmed = await confirmSpaceRemoval(
        {
          id,
          title: space.title,
          isOwn: space.isOwn,
          subjectName: subjectNames.get(space.subject_id),
          materialsCount: space.filesCount,
        },
        'spaces'
      )
      if (!confirmed) return

      await (space.isOwn ? deleteSpace(id) : unsubscribe(id))

      notifyDataChanged(space.isOwn ? 'spaces' : 'subscriptions')
      toast.success(
        space.isOwn ? 'Пространство удалено' : 'Вы отписались от пространства',
        { description: space.title }
      )
    } catch (error) {
      toast.error(
        space.isOwn
          ? 'Не удалось удалить пространство'
          : 'Не удалось отписаться',
        { description: errorText(error) }
      )
    }
  }

  async function handleRenameSpace(id: string, newTitle: string) {
    const space = spaces.find((item) => item.id === id)

    if (!space) return

    if (!space.isOwn) {
      toast.warning('Переименовать можно только своё пространство')
      return
    }

    try {
      await updateSpace(id, {
        title: newTitle,
      })

      notifyDataChanged('spaces')
      toast.success('Название пространства изменено', { description: newTitle })
    } catch (error) {
      toast.error('Не удалось переименовать пространство', {
        description: errorText(error),
      })
    }
  }

  return (
    <div className={styles.dashboard}>
      <Sidebar />

      <main className={styles.main}>
        <Header
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Поиск"
        />

        <div className={styles.content}>
          <h1 className={styles.sectionTitle}>Ваши предметные пространства</h1>

          <div className={styles.grid}>
            <button
              type="button"
              className={styles.actionCard}
              onClick={() => setIsCreateModalOpen(true)}
            >
              <span className={styles.actionIcon} aria-hidden="true">
                <Plus size={18} />
              </span>
              <span className={styles.actionText}>
                Создать новое
                <br />
                пространство
              </span>
            </button>

            <button
              type="button"
              className={styles.actionCard}
              onClick={() => setIsAddPublicModalOpen(true)}
            >
              <span className={styles.actionIcon} aria-hidden="true">
                <Globe size={24} />
              </span>
              <span className={styles.actionText}>
                Добавить
                <br />
                публичное пространство
              </span>
            </button>

            {cards.map((subject) => (
              <SubjectCard
                key={subject.id}
                subject={subject}
                variant="dashboard"
                onOpen={handleOpenSubject}
                onDelete={handleDeleteSpace}
                onRename={handleRenameSpace}
              />
            ))}
          </div>

          {statusText && (
            <p className={styles.empty}>
              {search.trim() && !loading && !loadError && <SearchEmptyIcon />}
              {statusText}
            </p>
          )}
        </div>
      </main>

      <Suspense fallback={null}>
        {isCreateModalOpen && (
          <CreateSpace
            isOpen
            subjects={subjects}
            onClose={() => setIsCreateModalOpen(false)}
            onCreate={handleCreateSpace}
          />
        )}

        {isAddPublicModalOpen && (
          <AddPublicSpace
            isOpen
            subjects={subjects}
            hiddenIds={spaces.map((space) => space.id)}
            onClose={() => setIsAddPublicModalOpen(false)}
          />
        )}
      </Suspense>
    </div>
  )
}
