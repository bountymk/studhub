import {
  Suspense,
  useCallback,
  useMemo,
  useState,
  useEffect,
  useRef,
} from 'react'
import {
  isCancelledError,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { ChevronDown, Check, ListFilter } from 'lucide-react'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { Header } from '@/components/Header/Header'
import { MaterialPreview, SpacePreview } from '@/shared/ui/lazyDialogs'
import { ApiError } from '@/shared/api/http'
import { useSession } from '@/shared/auth/useSession'
import { useErrorToast } from '@/shared/ui/errorNoticeEvents'
import { SearchEmptyState } from '@/shared/ui/SearchEmptyState'
import { notifyMaterialAdded, toast } from '@/shared/ui/toasts'
import {
  DATA_CHANGED_EVENT,
  getCatalog,
  linkCatalogMaterial,
  notifyDataChanged,
  type CatalogSort,
  type MaterialDto,
  type CatalogMaterialDto,
  type WorkspaceChange,
} from '@/shared/api/materials'
import { SubjectFilters } from '@/shared/ui/SubjectFilters'
import {
  AddMaterialButton,
  MaterialRow,
  MaterialsTable,
} from '@/components/MaterialsTable/MaterialsTable'
import type { SpaceDto, SubjectDto } from '@/shared/api/spaces'
import {
  ownSpacesQueryOptions,
  publicSpacesQuery,
  spaceMaterialsQuery,
  subjectsQuery,
  subscribedSpacesQueryOptions,
} from '@/shared/workspaceQueries'
import { CatalogMaterialLinkMenu } from './CatalogMaterialLinkMenu'
import styles from './CatalogPage.module.scss'

type SortType = CatalogSort

const emptySpaces: SpaceDto[] = []
const emptySubjects: SubjectDto[] = []

const sortGroups = [
  [
    {
      value: 'date_desc',
      label: 'По дате загрузки (сначала новые)',
      caption: 'По дате загрузки',
    },
    {
      value: 'date_asc',
      label: 'По дате загрузки (сначала старые)',
      caption: 'По дате загрузки',
    },
  ],
  [
    {
      value: 'title_asc',
      label: 'По названию (А — Я)',
      caption: 'По названию',
    },
    {
      value: 'title_desc',
      label: 'По названию (Я — А)',
      caption: 'По названию',
    },
  ],
  [
    { value: 'popular', label: 'По популярности', caption: 'По популярности' },
    { value: 'size', label: 'По объёму', caption: 'По объёму' },
  ],
] as const
const sortOptions = sortGroups.flat()

const sortableColumns = [
  {
    column: 'date',
    ascending: 'date_asc',
    descending: 'date_desc',
  },
  { column: 'size', ascending: 'size_asc', descending: 'size' },
  {
    column: 'additions',
    ascending: 'popular_asc',
    descending: 'popular',
  },
] as const

function waitForScroll(
  end: HTMLElement,
  root: HTMLElement,
  signal: AbortSignal
) {
  return new Promise<void>((resolve) => {
    const done = () => {
      observer.disconnect()
      signal.removeEventListener('abort', done)
      resolve()
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) done()
      },
      { root, rootMargin: '0px 0px 150px' }
    )
    signal.addEventListener('abort', done, { once: true })
    observer.observe(end)
  })
}

export function CatalogPage() {
  const [params, setParams] = useSearchParams()
  const spaceId = params.get('space_id') ?? undefined
  const { session } = useSession()
  const userId = session?.user.id
  const queryClient = useQueryClient()
  const ownSpacesQuery = useQuery(ownSpacesQueryOptions(userId))
  const publicSpaces = useQuery(publicSpacesQuery)
  const subscribedSpaces = useQuery(subscribedSpacesQueryOptions(userId))
  const subjectList = useQuery(subjectsQuery)
  const ownSpaces = ownSpacesQuery.data ?? emptySpaces
  const subjects = subjectList.data ?? emptySubjects
  useErrorToast(
    subjectList.error ?? publicSpaces.error ?? subscribedSpaces.error,
    'Не удалось загрузить предметы и пространства каталога'
  )

  const [activeFilter, setActiveFilter] = useState('Все')
  const [search, setSearch] = useState('')
  const [sortType, setSortType] = useState<SortType>('date_desc')
  const menuSort =
    sortType === 'popular_asc'
      ? 'popular'
      : sortType === 'size_asc'
        ? 'size'
        : sortType
  const sortCaption = sortOptions.find(
    ({ value }) => value === menuSort
  )?.caption
  const sortingBySize = menuSort === 'size'
  const [isSortOpen, setIsSortOpen] = useState(false)

  const sortRef = useRef<HTMLDivElement>(null)
  const linkMenuRef = useRef<HTMLDivElement>(null)
  const scrollArea = useRef<HTMLDivElement>(null)
  const catalogEnd = useRef<HTMLDivElement>(null)

  const [linkMenuId, setLinkMenuId] = useState<string | null>(null)

  const subscribedIds = useMemo(
    () => new Set(subscribedSpaces.data?.map(({ id }) => id)),
    [subscribedSpaces.data]
  )
  const allSpaces = useMemo(
    () => [
      ...new Map(
        [
          ...(publicSpaces.data ?? []),
          ...(subscribedSpaces.data ?? []),
          ...ownSpaces,
        ].map((space) => [space.id, space])
      ).values(),
    ],
    [publicSpaces.data, subscribedSpaces.data, ownSpaces]
  )

  const [materials, setMaterials] = useState<CatalogMaterialDto[]>([])

  const [preview, setPreview] = useState<MaterialDto | null>(null)
  const [selectedSpacePreview, setSelectedSpacePreview] =
    useState<SpaceDto | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [linking, setLinking] = useState(false)

  const linkingRef = useRef(false)

  const [revision, setRevision] = useState(0)
  const catalogRefreshPending = useRef(false)
  const closeLinkMenu = useCallback(() => {
    setLinkMenuId(null)
    if (catalogRefreshPending.current) {
      catalogRefreshPending.current = false
      setRevision((value) => value + 1)
    }
  }, [])

  // Reuse the existing public preview when opening a subscribed space.
  const requestedPreview =
    params.get('preview') === 'space'
      ? (allSpaces.find((space) => space.id === spaceId) ?? null)
      : null
  const spacePreview = selectedSpacePreview ?? requestedPreview

  function setSpacePreview(space: SpaceDto | null) {
    setSelectedSpacePreview(space)
    if (space === null && params.has('preview')) {
      const next = new URLSearchParams(params)
      next.delete('preview')
      setParams(next, { replace: true })
    }
  }

  useEffect(() => {
    if (!userId) return
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(
      async () => {
        setLoading(true)
        setError('')
        scrollArea.current?.scrollTo({ top: 0 })
        // Keep the open row mounted until the new results arrive. Otherwise a
        // debounced search discards the active add-to-space menu and its choice.
        if (!linkMenuRef.current) setMaterials([])
        try {
          const collected = new Map<string, CatalogMaterialDto>()
          let offset = 0
          let total = 0
          do {
            const filters = {
              space_id: spaceId,
              subject_id: activeFilter === 'Все' ? undefined : activeFilter,
              search: search.trim() || undefined,
              sort: sortType,
              limit: 30,
              offset,
            }
            const result = await queryClient.fetchQuery({
              queryKey: ['catalog-page', userId, filters],
              queryFn: ({ signal }) => getCatalog(filters, signal),
              retry: false,
            })
            if (signal.aborted) return
            for (const item of result.items) collected.set(item.id, item)
            setMaterials(Array.from(collected.values()))
            offset += result.items.length
            total = result.total
            if (!result.items.length) break
            if (offset < total && catalogEnd.current && scrollArea.current) {
              setLoading(false)
              await waitForScroll(
                catalogEnd.current,
                scrollArea.current,
                signal
              )
              if (signal.aborted) return
              setLoading(true)
            }
          } while (offset < total)
        } catch (reason) {
          if (!signal.aborted && !isCancelledError(reason)) {
            setMaterials([])
            const message =
              reason instanceof Error
                ? reason.message
                : 'Не удалось загрузить материалы'
            setError(message)
            toast.error('Каталог недоступен', {
              description: message,
              action: {
                label: 'Повторить',
                onClick: () => setRevision((value) => value + 1),
              },
            })
          }
        } finally {
          if (!signal.aborted) setLoading(false)
        }
      },
      search.trim() ? 250 : 0
    )

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [spaceId, activeFilter, search, sortType, revision, queryClient, userId])

  // Автоматическое обновление после добавления материалов.
  useEffect(() => {
    const refresh = (event: Event) => {
      const kind = (event as CustomEvent<WorkspaceChange>).detail
      if (kind === 'subscriptions' || kind === 'tests') return
      if (linkMenuId) catalogRefreshPending.current = true
      else setRevision((value) => value + 1)
    }

    window.addEventListener(DATA_CHANGED_EVENT, refresh)

    return () => {
      window.removeEventListener(DATA_CHANGED_EVENT, refresh)
    }
  }, [linkMenuId])

  // Закрытие меню при нажатии вне него.
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node

      if (sortRef.current && !sortRef.current.contains(target)) {
        setIsSortOpen(false)
      }

      if (linkMenuRef.current && !linkMenuRef.current.contains(target)) {
        closeLinkMenu()
      }
    }

    document.addEventListener('mousedown', handleClickOutside)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [closeLinkMenu])

  const handleSearchChange = (value: string) => {
    setSearch(value)
  }

  const handleFilterChange = (filter: string) => {
    setActiveFilter(filter)
  }

  // Добавление материала в выбранное пространство.
  async function handleLink(materialId: string, space: SpaceDto) {
    if (linkingRef.current) return

    linkingRef.current = true
    setLinking(true)

    try {
      let alreadyLinked = false
      try {
        await linkCatalogMaterial(space.id, materialId)
      } catch (reason) {
        if (!(reason instanceof ApiError) || reason.status !== 409) throw reason
        alreadyLinked = true
      }

      const { queryKey } = spaceMaterialsQuery(space.id)
      await queryClient.cancelQueries({ queryKey })
      const material = materials.find(({ id }) => id === materialId)
      queryClient.setQueryData(queryKey, (current) =>
        current && material && !current.some(({ id }) => id === materialId)
          ? [...current, material]
          : current
      )

      if (alreadyLinked) {
        toast.warning('Материал уже есть в пространстве', {
          description: space.title,
        })
      } else {
        setMaterials((items) =>
          items.map((item) =>
            item.id === materialId
              ? { ...item, additions_count: item.additions_count + 1 }
              : item
          )
        )
        notifyMaterialAdded(space.title)
      }

      notifyDataChanged()
    } finally {
      linkingRef.current = false
      setLinking(false)
    }
  }

  const subjectNames = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject.name])),
    [subjects]
  )

  // Подготавливаем данные для таблицы.
  const catalogItems = useMemo(() => {
    const spaceNames = new Map<string, SpaceDto>(
      allSpaces.map((space) => [space.id, space] as const)
    )

    return materials.map((material) => {
      const space = material.space_id
        ? spaceNames.get(material.space_id)
        : undefined
      return {
        material,
        subject: subjectNames.get(material.subject_id),
        space,
        spaceSubject: subjectNames.get(
          space?.subject_id ?? material.subject_id
        ),
      }
    })
  }, [materials, subjectNames, allSpaces])

  const listError =
    error ||
    (subjectList.error ?? publicSpaces.error ?? subscribedSpaces.error)?.message
  const showEmptyResults = !loading && !listError && materials.length === 0
  const statusText = loading ? 'Загрузка…' : listError

  const selectedSpace = allSpaces.find((space) => space.id === spaceId)

  return (
    <div className={styles.dashboard}>
      <Sidebar />

      <main className={styles.main}>
        <Header
          search={search}
          onSearchChange={handleSearchChange}
          showGreeting={false}
          searchPlaceholder="Поиск по каталогу публичных материалов..."
        />

        <div className={styles.content}>
          <h1 className={styles.sectionTitle}>
            {spaceId
              ? `Публичные материалы пространства «${selectedSpace?.title ?? '…'}»`
              : 'Общий каталог'}
          </h1>

          {/* Фильтры и сортировка */}
          <div className={styles.toolbar}>
            <SubjectFilters
              fill
              subjects={subjects}
              selected={activeFilter === 'Все' ? '' : activeFilter}
              onChange={(id) => handleFilterChange(id || 'Все')}
            />
            <div className={styles.sortWrapper} ref={sortRef}>
              <button
                type="button"
                className={styles.sortButton}
                onClick={() => setIsSortOpen((value) => !value)}
                aria-expanded={isSortOpen}
                aria-controls={isSortOpen ? 'catalog-sort-options' : undefined}
              >
                <ListFilter size={16} aria-hidden="true" />
                <span>
                  Сортировка: <strong>{sortCaption}</strong>
                </span>
                <ChevronDown
                  size={14}
                  className={styles.sortChevron}
                  aria-hidden="true"
                />
              </button>

              {isSortOpen && (
                <div className={styles.sortDropdown} id="catalog-sort-options">
                  {sortGroups.map((group) => (
                    <div className={styles.sortGroup} key={group[0].value}>
                      {group.map((option) => (
                        <button
                          type="button"
                          key={option.value}
                          className={`${styles.sortOption} ${
                            menuSort === option.value
                              ? styles.sortOptionActive
                              : ''
                          }`}
                          aria-pressed={menuSort === option.value}
                          onClick={() => {
                            setSortType(option.value)
                            setIsSortOpen(false)
                          }}
                        >
                          <Check
                            size={16}
                            className={styles.checkIcon}
                            aria-hidden="true"
                          />
                          <span>{option.label}</span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div
            className={styles.tableWrapper}
            ref={scrollArea}
            data-catalog-scroll
            role="region"
            aria-label="Список материалов каталога"
            tabIndex={0}
          >
            <MaterialsTable
              label="Материалы общего каталога"
              busy={loading}
              sorts={Object.fromEntries(
                sortableColumns.map(({ column, ascending, descending }) => [
                  column,
                  {
                    direction:
                      sortType === ascending
                        ? 'ascending'
                        : sortType === descending
                          ? 'descending'
                          : undefined,
                    onClick: () =>
                      setSortType(
                        sortType === descending ? ascending : descending
                      ),
                  },
                ])
              )}
            >
              {catalogItems.map(
                ({ material, subject, space, spaceSubject }) => (
                  <MaterialRow
                    key={material.id}
                    material={material}
                    subject={subject}
                    spaceTitle={space?.title}
                    spaceSubject={spaceSubject}
                    additions={material.additions_count}
                    sizeInBytes={sortingBySize}
                    previewId={{
                      icon: 'catalog-preview-icon',
                      title: 'catalog-preview-title',
                    }}
                    onPreview={() => setPreview(material)}
                    onOpenSpace={
                      space ? () => setSpacePreview(space) : undefined
                    }
                    actions={
                      <div
                        className={styles.linkWrapper}
                        data-open={linkMenuId === material.id || undefined}
                        ref={linkMenuId === material.id ? linkMenuRef : null}
                        onKeyDown={(event) => {
                          if (
                            event.key === 'Escape' &&
                            linkMenuId === material.id
                          ) {
                            event.preventDefault()
                            closeLinkMenu()
                            event.currentTarget.querySelector('button')?.focus()
                          }
                        }}
                      >
                        <AddMaterialButton
                          title="Добавить себе"
                          aria-label="Добавить материал в пространство"
                          aria-expanded={linkMenuId === material.id}
                          aria-controls={
                            linkMenuId === material.id
                              ? 'catalog-link-' + material.id
                              : undefined
                          }
                          onClick={() => {
                            if (linkMenuId === material.id) closeLinkMenu()
                            else setLinkMenuId(material.id)
                          }}
                        />
                        {linkMenuId === material.id && (
                          <CatalogMaterialLinkMenu
                            material={material}
                            spaces={ownSpaces}
                            subjects={subjects}
                            loadingSpaces={ownSpacesQuery.isPending}
                            spacesError={ownSpacesQuery.error?.message}
                            retrySpaces={() => void ownSpacesQuery.refetch()}
                            linking={linking}
                            onLink={(space) => handleLink(material.id, space)}
                          />
                        )}
                      </div>
                    }
                  />
                )
              )}
            </MaterialsTable>
            {showEmptyResults && (
              <div className={styles.emptyPanel}>
                <SearchEmptyState description="Попробуйте изменить поисковый запрос или выбрать другой предмет" />
              </div>
            )}
            {statusText && (
              <p className={styles.empty} role="status">
                {statusText}
              </p>
            )}
            <div
              ref={catalogEnd}
              className={styles.listEnd}
              aria-hidden="true"
            />
          </div>
        </div>
        <Suspense fallback={null}>
          {preview && (
            <MaterialPreview
              material={preview}
              onClose={() => setPreview(null)}
              onAdd={(space) => handleLink(preview.id, space)}
              linking={linking}
            />
          )}
          {spacePreview && (
            <SpacePreview
              key={spacePreview.id}
              space={spacePreview}
              subject={
                subjects.find(
                  (subject) => subject.id === spacePreview.subject_id
                )?.name
              }
              onClose={() => setSpacePreview(null)}
              canSubscribe={
                Boolean(session) &&
                spacePreview.is_public &&
                spacePreview.user_id !== session?.user.id &&
                !subscribedIds.has(spacePreview.id)
              }
            />
          )}
        </Suspense>
      </main>
    </div>
  )
}
