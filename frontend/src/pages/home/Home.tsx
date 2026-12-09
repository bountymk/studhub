import { MaterialPreview } from '@/shared/ui/MaterialPreview'
import { showError } from '@/shared/ui/errorNoticeEvents'
import { confirmAction } from '@/shared/ui/actionDialogs'
import { toast } from '@/shared/ui/toasts'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { Header } from '@/components/Header/Header'
import { SubjectCard } from '@/components/SubjectCard/SubjectCard'
import { RecentSummaries } from '@/components/RecentSummaries/RecentSummaries'
import { deleteSpace, unsubscribe, updateSpace } from '@/shared/api/spaces'
import { useWorkspaceData } from '@/shared/useWorkspaceData'
import { SearchEmptyIcon } from '@/shared/ui/SearchEmptyIcon'
import { subjectLook } from '@/shared/subjects'
import {
  type MaterialDto,
  materialFormat,
  notifyDataChanged,
  shareMaterial,
} from '@/shared/api/materials'
import type { Subject, Summary } from '@/data/dashboard'
import styles from './Home.module.scss'

export function Home() {
  const navigate = useNavigate()

  const {
    spaces,
    subjects: subjectList,
    materials,
    loading,
    error,
  } = useWorkspaceData()

  const [search, setSearch] = useState('')
  const [preview, setPreview] = useState<MaterialDto | null>(null)

  const normalizedSearch = search.trim().toLocaleLowerCase('ru')

  const subjectNames = useMemo(
    () => new Map(subjectList.map((item) => [item.id, item.name])),
    [subjectList]
  )

  const filteredSubjects = useMemo(
    () =>
      spaces
        .filter((space) =>
          space.title.toLocaleLowerCase('ru').includes(normalizedSearch)
        )
        .map((space): Subject => ({
          id: space.id,
          title: space.title,
          filesCount: space.filesCount,
          isOwn: space.isOwn,
          ...subjectLook(subjectNames.get(space.subject_id)),
        })),
    [spaces, subjectNames, normalizedSearch]
  )

  const filteredSummaries = useMemo(
    () =>
      materials
        .filter((item) =>
          [
            item.title,
            item.authors ?? '',
            item.description ?? '',
            subjectNames.get(item.subject_id) ?? '',
          ].some((value) =>
            value.toLocaleLowerCase('ru').includes(normalizedSearch)
          )
        )
        .slice(0, 5)
        .map((item): Summary => ({
          id: item.id,
          title: item.title,
          subtitle: item.description ?? '',
          format: materialFormat(item.file_type),
          subject: subjectNames.get(item.subject_id) ?? '—',
          addedAt: new Date(item.created_at).toLocaleDateString('ru-RU'),
          pages: item.page_count ?? '—',
        })),
    [materials, subjectNames, normalizedSearch]
  )

  // Открываем страницу конкретного пространства.
  function handleOpenSubject(subject: Subject) {
    navigate(
      subject.isOwn
        ? `/spaces/${encodeURIComponent(subject.id)}`
        : `/catalog?space_id=${encodeURIComponent(subject.id)}&preview=space`
    )
  }

  function handlePreview(item: Summary) {
    setPreview(materials.find((row) => row.id === item.id) ?? null)
  }

  async function handleDeleteSpace(id: string) {
    const space = spaces.find((item) => item.id === id)

    if (!space) return

    const action = space.isOwn ? 'Удалить пространство' : 'Отписаться'
    if (!(await confirmAction(`${action}?`, space.title, action))) return

    try {
      await (space.isOwn ? deleteSpace(id) : unsubscribe(id))

      notifyDataChanged()
      toast.success(
        space.isOwn ? 'Пространство удалено' : 'Вы отписались от пространства',
        { description: space.title }
      )
    } catch (reason) {
      showError(
        reason instanceof Error ? reason.message : 'Попробуйте ещё раз',
        space.isOwn
          ? 'Не удалось удалить пространство'
          : 'Не удалось отписаться'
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

      notifyDataChanged()
      toast.success('Название пространства изменено', { description: newTitle })
    } catch (reason) {
      showError(
        reason instanceof Error ? reason.message : 'Попробуйте ещё раз',
        'Не удалось переименовать пространство'
      )
    }
  }

  async function handleShare(item: Summary) {
    try {
      await shareMaterial(item.id)
    } catch (reason) {
      showError(
        reason instanceof Error ? reason.message : 'Не удалось получить ссылку'
      )
    }
  }

  return (
    <div className={styles.dashboard}>
      <Sidebar />

      <main className={styles.main}>
        <Header search={search} onSearchChange={setSearch} showGreeting />

        <div className={styles.content}>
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
                  onDelete={handleDeleteSpace}
                  onRename={handleRenameSpace}
                />
              ))}
            </div>

            {(loading || error || filteredSubjects.length === 0) && (
              <p className={styles.empty}>
                {normalizedSearch && !loading && !error && <SearchEmptyIcon />}
                {loading
                  ? 'Загрузка…'
                  : error || 'Предметные пространства не найдены.'}
              </p>
            )}
          </section>

          <RecentSummaries
            items={filteredSummaries}
            showSearchEmptyIcon={Boolean(
              normalizedSearch && !loading && !error
            )}
            onPreview={handlePreview}
            onShare={handleShare}
          />
        </div>
        {preview && (
          <MaterialPreview
            material={preview}
            onClose={() => setPreview(null)}
          />
        )}
      </main>
    </div>
  )
}
