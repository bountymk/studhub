import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, Folder, Lock, LockOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import { dismissToast, toast } from '@/shared/ui/toasts'
import { ApiError } from '@/shared/api/http'
import { useErrorToast } from '@/shared/ui/errorNoticeEvents'
import { Header } from '@/components/Header/Header'
import {
  MaterialsTable,
  type MaterialSortColumn,
  MaterialRow,
} from '@/components/MaterialsTable/MaterialsTable'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import {
  getCatalog,
  notifyDataChanged,
  updateMaterialPrivacy,
  type MaterialDto,
} from '@/shared/api/materials'
import { useSession } from '@/shared/auth/useSession'
import { SubjectFilters } from '@/shared/ui/SubjectFilters'
import { formatSize } from '@/shared/lib/formatSize'
import { MaterialPreview, UploadModal } from '@/shared/ui/lazyDialogs'
import { SearchEmptyState } from '@/shared/ui/SearchEmptyState'
import { ownMaterialsQueryKey, useOwnMaterials } from '@/shared/useOwnMaterials'
import { ownSpacesQueryOptions, subjectsQuery } from '@/shared/workspaceQueries'
import styles from './MyMaterialsPage.module.scss'

const DeleteMaterialDialog = lazy(() =>
  import('./DeleteMaterialDialog').then(({ DeleteMaterialDialog }) => ({
    default: DeleteMaterialDialog,
  }))
)
const EditMaterialDialog = lazy(() =>
  import('./EditMaterialDialog').then(({ EditMaterialDialog }) => ({
    default: EditMaterialDialog,
  }))
)

const ROWS_PER_BATCH = 20
const sizeNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })
const dateLabel = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
async function getSpaceAdditions(spaceId: string, signal: AbortSignal) {
  const additions = new Map<string, number>()
  let offset = 0

  while (true) {
    const page = await getCatalog(
      { space_id: spaceId, limit: 100, offset },
      signal
    )
    for (const material of page.items) {
      additions.set(material.id, material.additions_count)
    }

    offset += page.items.length
    if (!page.items.length || offset >= page.total) return additions
  }
}

export function MyMaterialsPage() {
  const { session } = useSession()
  const userId = session?.user.id
  const queryClient = useQueryClient()
  const materialsQuery = useOwnMaterials(userId)
  const spacesQuery = useQuery(ownSpacesQueryOptions(userId))
  const subjectList = useQuery(subjectsQuery)

  const [search, setSearch] = useState('')
  const [isUploadOpen, setIsUploadOpen] = useState(false)
  const [preview, setPreview] = useState<MaterialDto | null>(null)
  const [editing, setEditing] = useState<MaterialDto | null>(null)
  const [deleting, setDeleting] = useState<MaterialDto | null>(null)
  const [privacyPending, setPrivacyPending] = useState<Set<string>>(new Set())
  const privacyRequests = useRef(new Set<string>())
  const privacyErrors = useRef(new Map<string, number>())
  const [subjectId, setSubjectId] = useState('')
  const [sort, setSort] = useState<{
    key: MaterialSortColumn
    ascending: boolean
  }>({ key: 'date', ascending: false })
  const [visibility, setVisibility] = useState<'all' | 'public' | 'private'>(
    'all'
  )
  const [rowLimit, setRowLimit] = useState(ROWS_PER_BATCH)
  const scrollArea = useRef<HTMLDivElement>(null)
  const listEnd = useRef<HTMLDivElement>(null)

  useEffect(() => {
    scrollArea.current?.scrollTo(0, 0)
  }, [sort])

  const ownMaterials = materialsQuery.data ?? []
  const subjects = subjectList.data ?? []
  const spacesById = new Map(
    spacesQuery.data?.map((space) => [space.id, space])
  )
  const subjectsById = new Map(
    subjects.map((subject) => [subject.id, subject.name])
  )
  const publicCount = ownMaterials.filter(
    (material) => material.is_public
  ).length
  const needle = search.trim().toLocaleLowerCase('ru')
  const visible = ownMaterials.filter((material) => {
    const space = material.space_id
      ? spacesById.get(material.space_id)
      : undefined
    return (
      (!subjectId || material.subject_id === subjectId) &&
      (visibility === 'all' ||
        material.is_public === (visibility === 'public')) &&
      (!needle ||
        [
          material.title,
          material.authors,
          material.description,
          subjectsById.get(material.subject_id),
          space?.title,
        ].some((value) => value?.toLocaleLowerCase('ru').includes(needle)))
    )
  })
  const loading =
    materialsQuery.isPending || spacesQuery.isPending || subjectList.isPending
  const error = materialsQuery.error ?? spacesQuery.error ?? subjectList.error
  useErrorToast(error, 'Не удалось загрузить мои материалы')
  const noMaterials = !loading && !error && ownMaterials.length === 0
  const hasMore = !loading && !error && visible.length > rowLimit
  const publicSpacesInView = [
    ...new Set(
      visible
        .filter((material) => material.is_public)
        .map((material) => material.space_id)
        .filter((spaceId): spaceId is string => spaceId !== null)
    ),
  ]
  const additionsQueries = useQueries({
    queries: publicSpacesInView.map((spaceId) => ({
      queryKey: ['my-material-additions', userId, spaceId],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        getSpaceAdditions(spaceId, signal),
    })),
  })
  const additionsById = new Map(
    additionsQueries.flatMap((query) => (query.data ? [...query.data] : []))
  )
  function sortValue(material: MaterialDto) {
    if (sort.key === 'date') return Date.parse(material.created_at)
    if (sort.key === 'size') return material.file_size_bytes
    return material.is_public ? additionsById.get(material.id) : undefined
  }

  const visibleBatch = [...visible]
    .sort((a, b) => {
      const first = sortValue(a)
      const second = sortValue(b)
      if (first == null) return second == null ? 0 : 1
      if (second == null) return -1
      return sort.ascending ? first - second : second - first
    })
    .slice(0, rowLimit)
  const columns = ['date', 'size', 'additions'] as const
  const visibilityOptions = [
    { value: 'all', name: 'Все', count: ownMaterials.length },
    { value: 'public', name: 'Публичные', count: publicCount },
    {
      value: 'private',
      name: 'Приватные',
      count: ownMaterials.length - publicCount,
    },
  ] as const

  useEffect(() => {
    const end = listEnd.current
    if (!hasMore || !end) return

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          observer.disconnect()
          setRowLimit(rowLimit + ROWS_PER_BATCH)
        }
      },
      { root: scrollArea.current, rootMargin: '0px 0px 150px' }
    )
    observer.observe(end)
    return () => observer.disconnect()
  }, [hasMore, rowLimit])

  function resetList() {
    setRowLimit(ROWS_PER_BATCH)
    scrollArea.current?.scrollTo({ top: 0 })
  }

  async function cacheMaterial(updated: MaterialDto) {
    const queryKey = ownMaterialsQueryKey(userId)
    await queryClient.cancelQueries({ queryKey })
    queryClient.setQueryData<MaterialDto[]>(queryKey, (materials) =>
      materials?.map((material) =>
        material.id === updated.id ? updated : material
      )
    )
    notifyDataChanged()
    void queryClient.invalidateQueries({ queryKey: ['space'] })
    void queryClient.invalidateQueries({ queryKey: ['space-preview'] })
    void queryClient.invalidateQueries({ queryKey: ['space-materials'] })
    void queryClient.invalidateQueries({
      queryKey: ['catalog-space-material-ids'],
    })
  }

  async function handleMaterialSaved(updated: MaterialDto) {
    await cacheMaterial(updated)
    setEditing(null)
    toast.success('Изменения сохранены')
  }

  async function handlePrivacyChange(materialId: string, isPublic: boolean) {
    const material = queryClient
      .getQueryData<MaterialDto[]>(ownMaterialsQueryKey(userId))
      ?.find(({ id }) => id === materialId)
    if (
      !material ||
      material.is_public === isPublic ||
      privacyRequests.current.has(materialId)
    )
      return

    const previousError = privacyErrors.current.get(materialId)
    if (previousError !== undefined) dismissToast(previousError)
    privacyErrors.current.delete(materialId)
    privacyRequests.current.add(materialId)
    setPrivacyPending((current) => new Set(current).add(materialId))
    try {
      const updated = await updateMaterialPrivacy(materialId, isPublic)
      await cacheMaterial(updated)
      toast.success('Видимость материала изменена', {
        description: updated.is_public
          ? `«${updated.title}» теперь виден в общем каталоге.`
          : `«${updated.title}» скрыт из общего каталога.`,
      })
    } catch (error) {
      const canRetry =
        error instanceof ApiError && (error.status === 0 || error.status >= 500)
      const id = toast.error(
        error instanceof ApiError && error.status === 0
          ? 'Ошибка сети: не удалось обновить приватность'
          : 'Не удалось обновить приватность',
        {
          description: canRetry
            ? 'В интерфейсе сохранён прежний статус материала.'
            : error instanceof Error
              ? error.message
              : undefined,
          action: canRetry
            ? {
                label: 'Повторить',
                onClick: () => void handlePrivacyChange(materialId, isPublic),
              }
            : undefined,
        }
      )
      privacyErrors.current.set(materialId, id)
    } finally {
      privacyRequests.current.delete(materialId)
      setPrivacyPending((current) => {
        const next = new Set(current)
        next.delete(materialId)
        return next
      })
    }
  }

  async function handleMaterialDeleted(materialId: string) {
    const queryKey = ownMaterialsQueryKey(userId)
    await queryClient.cancelQueries({ queryKey })
    queryClient.setQueryData<MaterialDto[]>(queryKey, (materials) =>
      materials?.filter((material) => material.id !== materialId)
    )
    setDeleting(null)
    notifyDataChanged()
    toast.success('Материал удалён')
  }

  const uploadButton = (
    <button
      className={styles.uploadButton}
      type="button"
      onClick={() => setIsUploadOpen(true)}
    >
      <Plus size={17} aria-hidden="true" /> Загрузить материал
    </button>
  )

  return (
    <div className={styles.layout}>
      <Sidebar />
      <main className={styles.main}>
        <Header
          search={search}
          onSearchChange={(value) => {
            setSearch(value)
            resetList()
          }}
          showGreeting={false}
          searchPlaceholder="Поиск по моим материалам, автору, тегам..."
          materialsCount={materialsQuery.data?.length}
        />
        <h1 className={styles.title}>Мои материалы</h1>
        <div className={styles.filters}>
          <div
            className={styles.visibilityFilters}
            role="group"
            aria-label="Видимость материалов"
          >
            {visibilityOptions.map(({ value, name, count }) => (
              <button
                key={value}
                type="button"
                aria-pressed={visibility === value}
                onClick={() => {
                  setVisibility(value)
                  resetList()
                }}
              >
                {name}
                {loading || error ? '' : ' (' + count + ')'}
              </button>
            ))}
          </div>
          <SubjectFilters
            fill
            subjects={subjects}
            selected={subjectId}
            onChange={(id) => {
              setSubjectId(id)
              resetList()
            }}
          />
        </div>
        <div
          className={styles.list}
          ref={scrollArea}
          role="region"
          aria-label="Список моих материалов"
          tabIndex={0}
        >
          {!noMaterials && (
            <MaterialsTable
              label="Мои материалы"
              inventory
              busy={loading}
              sorts={Object.fromEntries(
                columns.map((key) => [
                  key,
                  {
                    direction:
                      sort.key === key
                        ? sort.ascending
                          ? 'ascending'
                          : 'descending'
                        : undefined,
                    disabled:
                      key === 'additions' &&
                      additionsQueries.some((query) => query.isPending),
                    onClick: () => {
                      setSort({
                        key,
                        ascending: sort.key === key && !sort.ascending,
                      })
                      setRowLimit(ROWS_PER_BATCH)
                    },
                  },
                ])
              )}
            >
              {!loading &&
                !error &&
                visibleBatch.map((material) => {
                  const space = material.space_id
                    ? spacesById.get(material.space_id)
                    : undefined
                  const subject = subjectsById.get(material.subject_id)
                  const isPublic = material.is_public
                  const additions = additionsById.get(material.id)
                  return (
                    <MaterialRow
                      key={material.id}
                      material={material}
                      subject={subject}
                      spaceTitle={space?.title}
                      spaceSubject={
                        space
                          ? (subjectsById.get(space.subject_id) ?? subject)
                          : subject
                      }
                      additions={
                        isPublic && additions !== undefined
                          ? sizeNumber.format(additions)
                          : undefined
                      }
                      onPreview={() => setPreview(material)}
                      sizeInBytes={sort.key === 'size'}
                      access={
                        <div
                          className={styles.privacy}
                          data-public={isPublic}
                          title={
                            isPublic ? 'Виден в каталоге' : 'Только для вас'
                          }
                        >
                          <LockOpen size={13} aria-hidden="true" />
                          <button
                            className={styles.privacySwitch}
                            type="button"
                            role="switch"
                            aria-label={
                              'Публичность материала «' + material.title + '»'
                            }
                            aria-checked={isPublic}
                            disabled={privacyPending.has(material.id)}
                            aria-busy={privacyPending.has(material.id)}
                            onClick={() =>
                              void handlePrivacyChange(material.id, !isPublic)
                            }
                          />
                          <Lock size={13} aria-hidden="true" />
                          <span>{isPublic ? 'Публичный' : 'Приватный'}</span>
                        </div>
                      }
                      actions={
                        <div className={styles.actions}>
                          <button
                            type="button"
                            aria-label={'Посмотреть ' + material.title}
                            title="Предпросмотр"
                            onClick={() => setPreview(material)}
                          >
                            <Eye size={16} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={'Редактировать ' + material.title}
                            title="Редактировать"
                            onClick={() => setEditing(material)}
                          >
                            <Pencil size={16} aria-hidden="true" />
                          </button>
                          <button
                            className={styles.deleteAction}
                            type="button"
                            aria-label={'Удалить ' + material.title}
                            title="Удалить материал"
                            onClick={() => setDeleting(material)}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        </div>
                      }
                    />
                  )
                })}
            </MaterialsTable>
          )}
          {loading && (
            <p className={styles.status} role="status">
              Загрузка материалов…
            </p>
          )}
          {!loading && error && (
            <div className={styles.status} role="alert">
              <p>{error.message}</p>
              <button
                type="button"
                onClick={() => {
                  if (materialsQuery.isError) void materialsQuery.refetch()
                  if (spacesQuery.isError) void spacesQuery.refetch()
                  if (subjectList.isError) void subjectList.refetch()
                }}
              >
                Повторить
              </button>
            </div>
          )}
          {noMaterials && (
            <section
              className={styles.emptyInventory}
              aria-labelledby="my-materials-empty-title"
            >
              <span className={styles.emptyFolder}>
                <Folder size={32} aria-hidden="true" />
              </span>
              <h2 id="my-materials-empty-title">
                У вас пока нет загруженных материалов
              </h2>
              <p>
                Загрузите лекции, конспекты или методички, чтобы управлять ими и
                делиться с одногруппниками
              </p>
              {uploadButton}
            </section>
          )}
          {!loading && !error && !noMaterials && visible.length === 0 && (
            <div className={styles.empty}>
              <SearchEmptyState description="В вашем каталоге пока нет материалов, соответствующих критериям поиска" />
            </div>
          )}
          {hasMore && (
            <div ref={listEnd} className={styles.listEnd} aria-hidden="true" />
          )}
        </div>
        <Suspense fallback={null}>
          <UploadModal
            isOpen={isUploadOpen}
            onClose={() => setIsUploadOpen(false)}
          />
          {preview && (
            <MaterialPreview
              material={preview}
              onClose={() => setPreview(null)}
            />
          )}
          {editing && (
            <EditMaterialDialog
              material={editing}
              subjects={subjects}
              spaces={spacesQuery.data ?? []}
              date={dateLabel.format(new Date(editing.created_at))}
              size={
                editing.file_size_bytes == null
                  ? undefined
                  : formatSize(editing.file_size_bytes)
              }
              onClose={() => setEditing(null)}
              onSaved={handleMaterialSaved}
            />
          )}
          {deleting && (
            <DeleteMaterialDialog
              material={deleting}
              subject={subjectsById.get(deleting.subject_id)}
              additions={additionsById.get(deleting.id)}
              size={
                deleting.file_size_bytes == null
                  ? undefined
                  : formatSize(deleting.file_size_bytes)
              }
              onClose={() => setDeleting(null)}
              onDeleted={handleMaterialDeleted}
            />
          )}
        </Suspense>
      </main>
    </div>
  )
}
