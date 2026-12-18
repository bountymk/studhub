import { lazy, Suspense, useState } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { AlertTriangle, File, LoaderCircle, Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Header } from '@/components/Header/Header'
import { RecentSummaries } from '@/components/RecentSummaries/RecentSummaries'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { SubjectCard } from '@/components/SubjectCard/SubjectCard'
import type { Subject } from '@/data/dashboard'
import {
  dashboardSpacesLimit,
  getDashboard,
  getDashboardMaterialAdditions,
  type DashboardMaterialDto,
  type DashboardSpaceDto,
} from '@/shared/api/dashboard'
import {
  getMaterials,
  notifyDataChanged,
  shareMaterial,
} from '@/shared/api/materials'
import {
  createSpace,
  deleteSpace,
  getSpace,
  unsubscribe,
  updateSpace,
  type SpaceCreateDto,
} from '@/shared/api/spaces'
import { useSession } from '@/shared/auth/useSession'
import { getVisitedSpaceIds } from '@/shared/spaceVisits'
import { subjectsQuery } from '@/shared/workspaceQueries'
import { subjectLook } from '@/shared/subjects'
import { confirmAction } from '@/shared/ui/actionDialogs'
import { Button } from '@/shared/ui/Button'
import { showError, useErrorToast } from '@/shared/ui/errorNoticeEvents'
import { MaterialPreview, UploadModal } from '@/shared/ui/lazyDialogs'
import { SearchEmptyState } from '@/shared/ui/SearchEmptyState'
import { toast } from '@/shared/ui/toasts'
import styles from './Home.module.scss'

const AddPublicSpace = lazy(() =>
  import('@/pages/spaces/AddPublicSpace/AddPublicSpace').then(
    ({ AddPublicSpace }) => ({ default: AddPublicSpace })
  )
)
const CreateSpace = lazy(() =>
  import('@/pages/spaces/CreateSpace').then(({ CreateSpace }) => ({
    default: CreateSpace,
  }))
)

export function Home() {
  const navigate = useNavigate()
  const { session } = useSession()
  const userId = session?.user.id
  const [search, setSearch] = useState('')
  const [preview, setPreview] = useState<DashboardMaterialDto | null>(null)
  const [dialog, setDialog] = useState<'create' | 'public' | 'upload' | null>(
    null
  )

  const dashboard = useQuery({
    queryKey: ['dashboard', userId],
    queryFn: ({ signal }) => getDashboard(signal),
    enabled: Boolean(userId),
    retry: false,
  })
  const subjects = useQuery({
    ...subjectsQuery,
    enabled: dialog === 'create' || dialog === 'public',
  })

  const spaces = dashboard.data?.spaces ?? []
  const materials = dashboard.data?.recent_materials ?? []
  const publicMaterials = materials.filter((material) => material.is_public)
  const catalogQueries = useQueries({
    queries: publicMaterials.map((material) => ({
      queryKey: ['dashboard-additions', userId, material.id],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getDashboardMaterialAdditions(material, signal),
      retry: false,
    })),
  })
  const additionsById = new Map<string, number>()
  publicMaterials.forEach((material, index) => {
    const count = catalogQueries[index].data
    if (count != null) additionsById.set(material.id, count)
  })
  const query = search.trim().toLocaleLowerCase('ru')
  const matchesSearch = (...values: (string | null)[]) =>
    values.some((value) => value?.toLocaleLowerCase('ru').includes(query))
  const spaceTitles = new Map(spaces.map((space) => [space.id, space.title]))
  const visits = new Map(
    getVisitedSpaceIds(userId).map((id, rank) => [id, rank])
  )
  const visibleSpaces = spaces
    .filter((space) => matchesSearch(space.title, space.subject_name))
    .sort(
      (a, b) =>
        (visits.get(a.id) ?? visits.size) - (visits.get(b.id) ?? visits.size)
    )
    .slice(0, dashboardSpacesLimit)
  const visibleMaterials = materials.filter((material) =>
    matchesSearch(
      material.title,
      material.authors,
      material.description,
      material.subject_name,
      (material.space_id ? spaceTitles.get(material.space_id) : null) ?? null
    )
  )
  const loading =
    dashboard.isPending || (dashboard.isError && dashboard.isFetching)
  const error = loading ? null : dashboard.error
  useErrorToast(error, 'Не удалось загрузить главную страницу')
  const closeDialog = () => setDialog(null)

  function handleOpenSubject(subject: Subject) {
    const path = `/spaces/${encodeURIComponent(subject.id)}`
    navigate(subject.isOwn ? path : `${path}?view=public`)
  }

  async function handleCreateSpace(data: SpaceCreateDto) {
    await createSpace(data)
    notifyDataChanged('spaces')
    toast.success('Пространство создано', { description: data.title })
  }

  async function handleDeleteSpace(id: string) {
    const space = spaces.find((item) => item.id === id)
    if (!space) return

    const action = space.is_own ? 'Удалить пространство' : 'Отписаться'
    try {
      const blocked = space.is_own && (await hasOriginalMaterials(id))
      const confirmed = await confirmAction(
        `${action}?`,
        space.is_own ? undefined : space.title,
        action,
        space.is_own
          ? {
              danger: true,
              dashboard: true,
              confirmDisabled: blocked,
              details: <SpaceDeletionDetails space={space} blocked={blocked} />,
            }
          : undefined
      )
      if (!confirmed) return

      if (space.is_own && (await hasOriginalMaterials(id))) {
        showError(
          'В пространстве появились загруженные файлы. Удаление недоступно, чтобы сохранить их.',
          'Не удалось удалить пространство'
        )
        return
      }

      await (space.is_own ? deleteSpace(id) : unsubscribe(id))
      notifyDataChanged(space.is_own ? 'spaces' : 'subscriptions')
      toast.success(
        space.is_own ? 'Пространство удалено' : 'Вы отписались от пространства',
        { description: space.title }
      )
    } catch (reason) {
      showError(
        reason instanceof Error ? reason.message : 'Попробуйте ещё раз',
        space.is_own
          ? 'Не удалось удалить пространство'
          : 'Не удалось отписаться'
      )
    }
  }

  async function handleRenameSpace(id: string, title: string) {
    try {
      await updateSpace(id, { title })
      notifyDataChanged('spaces')
      toast.success('Название пространства изменено', { description: title })
    } catch (reason) {
      showError(
        reason instanceof Error ? reason.message : 'Попробуйте ещё раз',
        'Не удалось переименовать пространство'
      )
    }
  }

  async function handleShare(material: DashboardMaterialDto) {
    if (!material.is_public) {
      toast.info('Материал приватный', {
        description:
          'Чтобы поделиться ссылкой, сначала опубликуйте материал в разделе «Мои материалы».',
      })
      return
    }
    try {
      await shareMaterial(material.id)
    } catch (reason) {
      showError(
        reason instanceof Error ? reason.message : 'Повторите попытку.',
        'Не удалось получить ссылку на материал'
      )
    }
  }

  return (
    <div className={styles.dashboard}>
      <Sidebar onUpload={() => setDialog('upload')} />

      <main className={styles.main}>
        <Header
          search={search}
          onSearchChange={setSearch}
          showGreeting
          searchPlaceholder="Поиск"
        />

        <div className={styles.content}>
          <section aria-labelledby="dashboard-spaces" aria-busy={loading}>
            <h1 id="dashboard-spaces" className={styles.sectionTitle}>
              Ваши предметные пространства
            </h1>

            {loading ? (
              <div className={styles.subjectGrid} aria-hidden="true">
                {Array.from({ length: dashboardSpacesLimit }, (_, index) => (
                  <div className={styles.cardSkeleton} key={index} />
                ))}
              </div>
            ) : error ? (
              <div className={styles.spaceEmpty}>
                <p>{error.message}</p>
                <Button type="button" onClick={() => void dashboard.refetch()}>
                  Повторить
                </Button>
              </div>
            ) : spaces.length === 0 ? (
              <div className={styles.spaceEmpty}>
                <strong>У вас пока нет пространств</strong>
                <p>
                  Создайте своё первое пространство для подготовки или добавьте
                  готовое из публичных
                </p>
                <div className={styles.emptyActions}>
                  <Button
                    type="button"
                    className={styles.primaryAction}
                    onClick={() => setDialog('create')}
                  >
                    <Plus size={12} strokeWidth={3} aria-hidden="true" />{' '}
                    Создать пространство
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className={styles.secondaryAction}
                    onClick={() => setDialog('public')}
                  >
                    Добавить публичное
                  </Button>
                </div>
              </div>
            ) : visibleSpaces.length === 0 ? (
              <SearchEmptyState description="Попробуйте изменить поисковый запрос" />
            ) : (
              <div className={styles.subjectGrid}>
                {visibleSpaces.map((space) => (
                  <SubjectCard
                    key={space.id}
                    variant="dashboard"
                    subject={{
                      id: space.id,
                      title: space.title,
                      filesCount: space.materials_count,
                      isOwn: space.is_own,
                      ...subjectLook(space.subject_name),
                    }}
                    onOpen={handleOpenSubject}
                    onDelete={handleDeleteSpace}
                    onRename={space.is_own ? handleRenameSpace : undefined}
                  />
                ))}
              </div>
            )}
          </section>

          <section aria-labelledby="dashboard-materials" aria-busy={loading}>
            <h2 id="dashboard-materials" className={styles.sectionTitle}>
              Последние учебные материалы
            </h2>
            {loading ? (
              <div className={styles.materialEmpty} role="status">
                <LoaderCircle
                  className={styles.spinner}
                  size={24}
                  aria-hidden="true"
                />
                Загрузка дашборда…
              </div>
            ) : error ? (
              <div className={styles.materialEmpty}>
                Не удалось загрузить материалы
              </div>
            ) : materials.length === 0 ? (
              <div className={styles.materialEmpty}>
                <span className={styles.emptyIcon}>
                  <File size={36} strokeWidth={1.4} aria-hidden="true" />
                </span>
                <strong>Здесь появятся ваши недавние материалы</strong>
                <p>
                  Загрузите свой первый конспект или добавьте учебный материал
                  из Общего каталога
                </p>
                <div className={styles.emptyActions}>
                  <Button
                    type="button"
                    className={styles.primaryAction}
                    onClick={() => setDialog('upload')}
                  >
                    <Plus size={12} strokeWidth={3} aria-hidden="true" />{' '}
                    Загрузить материал
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    className={styles.secondaryAction}
                    onClick={() => navigate('/catalog')}
                  >
                    Перейти в каталог
                  </Button>
                </div>
              </div>
            ) : visibleMaterials.length === 0 ? (
              <SearchEmptyState description="Попробуйте изменить поисковый запрос" />
            ) : (
              <RecentSummaries
                items={visibleMaterials}
                spaceTitles={spaceTitles}
                additionsById={additionsById}
                onPreview={setPreview}
                onShare={handleShare}
              />
            )}
          </section>
        </div>
      </main>

      <Suspense fallback={null}>
        {preview && (
          <MaterialPreview
            material={preview}
            onClose={() => setPreview(null)}
          />
        )}
        {dialog === 'upload' && <UploadModal onClose={closeDialog} />}
        {dialog === 'create' && (
          <CreateSpace
            isOpen
            subjects={subjects.data ?? []}
            onClose={closeDialog}
            onCreate={handleCreateSpace}
          />
        )}
        {dialog === 'public' && (
          <AddPublicSpace
            isOpen
            subjects={subjects.data ?? []}
            hiddenIds={spaces.map((space) => space.id)}
            onClose={closeDialog}
          />
        )}
      </Suspense>
    </div>
  )
}

const russianPlural = new Intl.PluralRules('ru')

async function hasOriginalMaterials(spaceId: string) {
  const files = await getMaterials(spaceId)
  return files.some((file) => file.space_id === spaceId)
}

function quantity(count: number, one: string, few: string, many: string) {
  const plural = russianPlural.select(count)
  return `${count} ${plural === 'one' ? one : plural === 'few' ? few : many}`
}

function SpaceDeletionDetails({
  space,
  blocked,
}: {
  space: DashboardSpaceDto
  blocked: boolean
}) {
  const { icon: Icon, theme } = subjectLook(space.subject_name)
  const details = useQuery({
    queryKey: ['space', space.id],
    queryFn: ({ signal }) => getSpace(space.id, signal),
    retry: false,
  })
  const materialsCount = details.data?.materials.total ?? space.materials_count
  const testCount = details.data?.tests.length

  return (
    <>
      <div className={styles.deleteSpace}>
        <span
          className={styles.deleteIcon}
          data-subject={theme}
          aria-hidden="true"
        >
          {theme === 'math' ? (
            <Icon size={18} strokeWidth={1.9} />
          ) : (
            space.title.slice(0, 1).toLocaleUpperCase('ru')
          )}
        </span>
        <div>
          <strong>{space.title}</strong>
          <small>
            {quantity(materialsCount, 'материал', 'материала', 'материалов')}
            {testCount != null &&
              ` • ${quantity(testCount, 'тест', 'теста', 'тестов')}`}
          </small>
        </div>
      </div>
      <div className={styles.deleteWarning}>
        <strong>
          <AlertTriangle size={20} aria-hidden="true" />
          Последствия удаления:
        </strong>
        <ul>
          <li>Пространство и все созданные в нём тесты будут удалены</li>
          <li>Привязки материалов внутри пространства будут разорваны</li>
          <li>
            {blocked
              ? 'Удаление недоступно: в пространстве есть исходные файлы, которые сервер удалит вместе с ним.'
              : 'Загруженные вами файлы сохранятся в разделе «Мои материалы»'}
          </li>
        </ul>
      </div>
    </>
  )
}
