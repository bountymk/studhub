import { useEffect, useRef, useState } from 'react'
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, Folder, Lock, LockOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import { dismissToast, toast } from '@/shared/ui/toasts'
import { ApiError } from '@/shared/api/http'
import { useErrorToast } from '@/shared/ui/errorNoticeEvents'
import { Header } from '@/components/Header/Header'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import {
  DATA_CHANGED_EVENT,
  getCatalog,
  materialFormat,
  notifyDataChanged,
  updateMaterialPrivacy,
  type MaterialDto,
} from '@/shared/api/materials'
import { getMySpaces, getSubjects } from '@/shared/api/spaces'
import { useSession } from '@/shared/auth/useSession'
import { subjectLook } from '@/shared/subjects'
import { MaterialPreview } from '@/shared/ui/MaterialPreview'
import { SearchEmptyState } from '@/shared/ui/SearchEmptyState'
import { UploadModal } from '@/shared/ui/UploadModal'
import { ownMaterialsQueryKey, useOwnMaterials } from '@/shared/useOwnMaterials'
import { DeleteMaterialDialog } from './DeleteMaterialDialog'
import { EditMaterialDialog } from './EditMaterialDialog'
import styles from './MyMaterialsPage.module.scss'

const ROWS_PER_BATCH = 20
const SIZE_UNITS = ['Б', 'КБ', 'МБ', 'ГБ']
const sizeNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })
const dateLabel = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

function formatSize(bytes: number) {
  const unit = Math.min(
    Math.floor(Math.log(Math.max(bytes, 1)) / Math.log(1024)),
    SIZE_UNITS.length - 1
  )
  return sizeNumber.format(bytes / 1024 ** unit) + ' ' + SIZE_UNITS[unit]
}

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
  const contextQuery = useQuery({
    queryKey: ['my-materials-context', userId],
    enabled: Boolean(userId),
    queryFn: async ({ signal }) => {
      const [spaces, subjects] = await Promise.all([
        getMySpaces(signal),
        getSubjects(signal),
      ])
      return { spaces, subjects }
    },
  })

  const [search, setSearch] = useState('')
  const [isUploadOpen, setIsUploadOpen] = useState(false)
  const [preview, setPreview] = useState<MaterialDto | null>(null)
  const [editing, setEditing] = useState<MaterialDto | null>(null)
  const [deleting, setDeleting] = useState<MaterialDto | null>(null)
  const [privacyPending, setPrivacyPending] = useState<Set<string>>(new Set())
  const privacyRequests = useRef(new Set<string>())
  const privacyErrors = useRef(new Map<string, number>())
  const [subjectId, setSubjectId] = useState('')
  const [visibility, setVisibility] = useState<'all' | 'public' | 'private'>(
    'all'
  )
  const [rowLimit, setRowLimit] = useState(ROWS_PER_BATCH)
  const scrollArea = useRef<HTMLDivElement>(null)
  const listEnd = useRef<HTMLDivElement>(null)

  const ownMaterials = materialsQuery.data ?? []
  const subjects = contextQuery.data?.subjects ?? []
  const spacesById = new Map(
    contextQuery.data?.spaces.map((space) => [space.id, space])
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
  const visibleBatch = visible.slice(0, rowLimit)
  const loading = materialsQuery.isPending || contextQuery.isPending
  const error = materialsQuery.error ?? contextQuery.error
  useErrorToast(error, 'Не удалось загрузить мои материалы')
  const noMaterials = !loading && !error && ownMaterials.length === 0
  const hasMore = !loading && !error && visible.length > rowLimit
  const publicSpacesInView = [
    ...new Set(
      visibleBatch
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
    function refresh() {
      void queryClient.invalidateQueries({
        queryKey: ['my-materials-context', userId],
      })
      void queryClient.invalidateQueries({
        queryKey: ['my-material-additions', userId],
      })
    }
    window.addEventListener(DATA_CHANGED_EVENT, refresh)
    return () => window.removeEventListener(DATA_CHANGED_EVENT, refresh)
  }, [queryClient, userId])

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
          searchPlaceholder="Поиск по моим материалам, автору, предмету..."
          materialsCount={materialsQuery.data?.length}
        />
        <div className={styles.title}>
          <h1>Мои материалы</h1>
          {!noMaterials && uploadButton}
        </div>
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
          <div
            className={styles.subjectFilters}
            role="group"
            aria-label="Предметы"
          >
            <button
              type="button"
              aria-pressed={!subjectId}
              onClick={() => {
                setSubjectId('')
                resetList()
              }}
            >
              Все предметы
            </button>
            {subjects.map((subject) => (
              <button
                key={subject.id}
                type="button"
                data-subject={subjectLook(subject.name).theme}
                aria-pressed={subjectId === subject.id}
                onClick={() => {
                  setSubjectId(subject.id)
                  resetList()
                }}
              >
                {subject.name}
              </button>
            ))}
          </div>
        </div>
        <div
          className={styles.list}
          ref={scrollArea}
          role="region"
          aria-label="Список моих материалов"
          tabIndex={0}
        >
          <div
            role="table"
            aria-label="Мои материалы"
            aria-busy={loading}
            hidden={noMaterials}
          >
            <div className={styles.columns} role="row">
              <span role="columnheader">Формат</span>
              <span role="columnheader">Название материала и автор</span>
              <span role="columnheader">Предмет / раздел</span>
              <span role="columnheader">Пространство</span>
              <span role="columnheader">Статус приватности</span>
              <span role="columnheader">Кол-во добавлений</span>
              <span role="columnheader">Действия</span>
            </div>
            <div className={styles.rows} role="rowgroup">
              {!loading &&
                !error &&
                visibleBatch.map((material) => {
                  const space = material.space_id
                    ? spacesById.get(material.space_id)
                    : undefined
                  const subject = subjectsById.get(material.subject_id)
                  const format = materialFormat(material.file_type)
                  const isPublic = material.is_public
                  const additions = additionsById.get(material.id)
                  return (
                    <div className={styles.row} role="row" key={material.id}>
                      <div className={styles.fileFormat} role="cell">
                        <button
                          type="button"
                          className={styles.formatBadge}
                          data-format={format}
                          aria-label={`Предпросмотр материала: ${material.title}`}
                          onClick={() => setPreview(material)}
                        >
                          {format}
                        </button>
                        {material.file_size_bytes != null && (
                          <small>{formatSize(material.file_size_bytes)}</small>
                        )}
                      </div>
                      <div className={styles.materialDetails} role="cell">
                        <button
                          type="button"
                          className={styles.materialTitle}
                          onClick={() => setPreview(material)}
                        >
                          {material.title}
                        </button>
                        <small>
                          {material.authors &&
                            'Автор: ' + material.authors + ' · '}
                          Добавлено:{' '}
                          {dateLabel.format(new Date(material.created_at))}
                        </small>
                      </div>
                      <div role="cell">
                        <span
                          className={styles.subjectTag}
                          data-subject={subjectLook(subject).theme}
                        >
                          {subject ?? '—'}
                        </span>
                      </div>
                      <div role="cell">
                        <span className={styles.spaceTag}>
                          {space?.title ?? '—'}
                        </span>
                      </div>
                      <div
                        className={styles.privacy}
                        role="cell"
                        title="Видимость материала в общем каталоге"
                      >
                        <div className={styles.switchGroup}>
                          <LockOpen size={12} aria-hidden="true" />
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
                          <Lock size={12} aria-hidden="true" />
                        </div>
                        <div>
                          <strong data-public={isPublic}>
                            {isPublic ? 'Публичный' : 'Приватный'}
                          </strong>
                          <small>
                            {isPublic ? 'Виден в каталоге' : 'Только для вас'}
                          </small>
                        </div>
                      </div>
                      <div className={styles.additions} role="cell">
                        {isPublic ? (
                          additions === undefined ? (
                            '—'
                          ) : (
                            sizeNumber.format(additions)
                          )
                        ) : (
                          <>
                            <Lock size={15} aria-hidden="true" /> Личный контент
                          </>
                        )}
                      </div>
                      <div className={styles.actions} role="cell">
                        <button
                          type="button"
                          aria-label={'Посмотреть ' + material.title}
                          title="Предпросмотр"
                          onClick={() => setPreview(material)}
                        >
                          <Eye size={18} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={'Редактировать ' + material.title}
                          title="Редактировать"
                          onClick={() => setEditing(material)}
                        >
                          <Pencil size={17} aria-hidden="true" />
                        </button>
                        <button
                          className={styles.deleteAction}
                          type="button"
                          aria-label={'Удалить ' + material.title}
                          title="Удалить материал"
                          onClick={() => setDeleting(material)}
                        >
                          <Trash2 size={18} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )
                })}
            </div>
          </div>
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
                  void materialsQuery.refetch()
                  void contextQuery.refetch()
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
            originalSpace={
              editing.space_id ? spacesById.get(editing.space_id) : undefined
            }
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
      </main>
    </div>
  )
}
