import { useCallback, useMemo, useState, useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import {
  Plus,
  Calendar,
  Users,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Check,
  ListFilter,
} from 'lucide-react'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { Header } from '@/components/Header/Header'
import { MaterialPreview } from '@/shared/ui/MaterialPreview'
import { SpacePreview } from '@/shared/ui/SpacePreview'
import { ApiError } from '@/shared/api/http'
import { useSession } from '@/shared/auth/useSession'
import { SearchEmptyState } from '@/shared/ui/SearchEmptyState'
import { notifyMaterialAdded, toast } from '@/shared/ui/toasts'
import {
  DATA_CHANGED_EVENT,
  getCatalog,
  linkCatalogMaterial,
  materialFormat,
  notifyDataChanged,
  type CatalogSort,
  type MaterialDto,
  type CatalogMaterialDto,
} from '@/shared/api/materials'
import {
  getMySpaces,
  getPublicSpaces,
  getSubscribedSpaces,
  getSubjects,
  type SpaceDto,
  type SubjectDto,
} from '@/shared/api/spaces'
import { subjectLook } from '@/shared/subjects'
import { formatSize } from '@/shared/lib/formatSize'
import { materialSpaceQueryKey } from '@/shared/useMaterialSpaceMembership'
import { CatalogMaterialLinkMenu } from './CatalogMaterialLinkMenu'
import styles from './CatalogPage.module.scss'

type SortType = CatalogSort

const emptySpaces: SpaceDto[] = []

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
    title: 'Дата загрузки',
    ascending: 'date_asc',
    descending: 'date_desc',
  },
  { column: 'size', title: 'Объём', ascending: 'size_asc', descending: 'size' },
  {
    column: 'additions',
    title: 'Добавления',
    ascending: 'popular_asc',
    descending: 'popular',
  },
] as const

function waitForScroll(end: HTMLElement, signal: AbortSignal) {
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
      { rootMargin: '600px' }
    )
    signal.addEventListener('abort', done, { once: true })
    observer.observe(end)
  })
}

export function CatalogPage() {
  const [params, setParams] = useSearchParams()
  const spaceId = params.get('space_id') ?? undefined
  const { session } = useSession()
  const queryClient = useQueryClient()
  const ownSpacesQuery = useQuery({
    queryKey: ['catalog-own-spaces', session?.user.id],
    queryFn: ({ signal }) => getMySpaces(signal),
    enabled: Boolean(session),
  })
  const ownSpaces = ownSpacesQuery.data ?? emptySpaces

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
  const catalogEnd = useRef<HTMLDivElement>(null)

  const [linkMenuId, setLinkMenuId] = useState<string | null>(null)

  const [externalSpaces, setExternalSpaces] = useState<SpaceDto[]>([])
  const [subscribedIds, setSubscribedIds] = useState<Set<string>>(new Set())
  const [subjects, setSubjects] = useState<SubjectDto[]>([])
  const allSpaces = useMemo(
    () => [
      ...new Map(
        [...externalSpaces, ...ownSpaces].map((space) => [space.id, space])
      ).values(),
    ],
    [externalSpaces, ownSpaces]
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

  // Загружаем пространства и предметы.
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal

    Promise.all([
      getPublicSpaces(signal),
      getSubscribedSpaces(signal),
      getSubjects(signal),
    ])
      .then(([publicSpaces, subscribedSpaces, subjectList]) => {
        if (signal.aborted) return

        setExternalSpaces([...publicSpaces, ...subscribedSpaces])
        setSubscribedIds(new Set(subscribedSpaces.map((space) => space.id)))
        setSubjects(subjectList)
      })
      .catch((reason) => {
        if (!signal.aborted) {
          setError(
            reason instanceof Error
              ? reason.message
              : 'Не удалось загрузить каталог'
          )
        }
      })

    return () => controller.abort()
  }, [revision, spaceId])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const timer = setTimeout(
      async () => {
        setLoading(true)
        setError('')
        setMaterials([])
        try {
          const collected = new Map<string, CatalogMaterialDto>()
          let offset = 0
          let total = 0
          do {
            const result = await getCatalog(
              {
                space_id: spaceId,
                subject_id: activeFilter === 'Все' ? undefined : activeFilter,
                search: search.trim() || undefined,
                sort: sortType,
                limit: 30,
                offset,
              },
              signal
            )
            if (signal.aborted) return
            for (const item of result.items) collected.set(item.id, item)
            setMaterials(Array.from(collected.values()))
            offset += result.items.length
            total = result.total
            if (!result.items.length) break
            if (offset < total && catalogEnd.current) {
              setLoading(false)
              await waitForScroll(catalogEnd.current, signal)
              if (signal.aborted) return
              setLoading(true)
            }
          } while (offset < total)
        } catch (reason) {
          if (!signal.aborted) {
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
  }, [spaceId, activeFilter, search, sortType, revision])

  // Автоматическое обновление после добавления материалов.
  useEffect(() => {
    const refresh = () => {
      void queryClient.invalidateQueries({ queryKey: ['catalog-own-spaces'] })
      void queryClient.invalidateQueries({
        queryKey: ['catalog-space-material-ids'],
        refetchType: 'none',
      })
      if (linkMenuId) catalogRefreshPending.current = true
      else setRevision((value) => value + 1)
    }

    window.addEventListener(DATA_CHANGED_EVENT, refresh)

    return () => {
      window.removeEventListener(DATA_CHANGED_EVENT, refresh)
    }
  }, [linkMenuId, queryClient])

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

      const queryKey = materialSpaceQueryKey(space.id)
      await queryClient.cancelQueries({ queryKey })
      queryClient.setQueryData<string[]>(queryKey, (ids) =>
        ids && !ids.includes(materialId) ? [...ids, materialId] : ids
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
      const author = material.authors || '—'

      const space = material.space_id
        ? spaceNames.get(material.space_id)
        : undefined

      // Иконка определяется по предмету пространства,
      // а не по формату файла и не по фиксированному символу.
      const spaceSubject = subjectNames.get(
        space?.subject_id ?? material.subject_id
      )

      const spaceAppearance = subjectLook(spaceSubject)

      return {
        ...material,

        format: materialFormat(material.file_type),

        author,

        authorInitials: author
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part[0])
          .join(''),

        description: material.description || '—',

        subject: subjectNames.get(material.subject_id) || '—',

        spaceName: space?.title || '—',
        space,

        spaceLook: spaceAppearance,

        date: new Date(material.created_at).toLocaleDateString('ru-RU'),

        size:
          material.file_size_bytes == null
            ? null
            : formatSize(material.file_size_bytes),

        additions: material.additions_count,
      }
    })
  }, [materials, subjectNames, allSpaces])

  const showEmptyResults = !loading && !error && materials.length === 0
  const statusText = loading ? 'Загрузка…' : error

  const selectedSpace = allSpaces.find((space) => space.id === spaceId)

  return (
    <div className={styles.dashboard}>
      <Sidebar />

      <main className={styles.main}>
        <Header
          search={search}
          onSearchChange={handleSearchChange}
          showGreeting={false}
          compactProfile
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
            <div className={styles.filters}>
              <button
                type="button"
                aria-pressed={activeFilter === 'Все'}
                className={`${styles.filter} ${
                  activeFilter === 'Все' ? styles.filterActive : ''
                }`}
                onClick={() => handleFilterChange('Все')}
              >
                Все
              </button>

              {subjects.map((subject) => (
                <button
                  type="button"
                  key={subject.id}
                  aria-pressed={activeFilter === subject.id}
                  className={`${styles.filter} ${
                    styles[subjectLook(subject.name).theme]
                  } ${activeFilter === subject.id ? styles.filterActive : ''}`}
                  onClick={() => handleFilterChange(subject.id)}
                >
                  {subject.name}
                </button>
              ))}
            </div>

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

          {/* Таблица материалов */}
          <div
            className={`${styles.tableWrapper} ${showEmptyResults ? styles.emptyTable : ''}`}
          >
            <div className={styles.tableHeader}>
              <span className={styles.formatHeading}>ФОРМАТ</span>
              <span>НАЗВАНИЕ МАТЕРИАЛА</span>
              <span data-catalog-column="author">АВТОР</span>
              <span data-catalog-column="subject">ПРЕДМЕТ / РАЗДЕЛ</span>
              <span data-catalog-column="space">ПРОСТРАНСТВО</span>
              {sortableColumns.map(
                ({ column, title, ascending, descending }) => {
                  const isAscending = sortType === ascending
                  const isDescending = sortType === descending
                  const SortIcon = isAscending ? ArrowUp : ArrowDown
                  return (
                    <span key={column} data-catalog-column={column}>
                      <button
                        type="button"
                        className={styles.columnSortButton}
                        aria-pressed={isAscending || isDescending}
                        title={
                          column === 'size'
                            ? 'Сортировать по размеру файла'
                            : undefined
                        }
                        onClick={() =>
                          setSortType(isDescending ? ascending : descending)
                        }
                      >
                        {title}
                        <SortIcon size={10} aria-hidden="true" />
                      </button>
                    </span>
                  )
                }
              )}
              <span></span>
            </div>

            <div className={styles.list}>
              {catalogItems.map((item) => {
                const SpaceIcon = item.spaceLook.icon

                return (
                  <div key={item.id} className={styles.row}>
                    <button
                      type="button"
                      id={`catalog-preview-icon-${item.id}`}
                      className={styles.format}
                      data-format={item.format.toLowerCase()}
                      aria-label={`Предпросмотр материала: ${item.title}`}
                      onClick={() => setPreview(item)}
                    >
                      {item.format}
                    </button>

                    <div className={styles.titleCol}>
                      <button
                        type="button"
                        id={`catalog-preview-title-${item.id}`}
                        className={styles.title}
                        onClick={() => setPreview(item)}
                      >
                        {item.title}
                      </button>

                      <span className={styles.description}>
                        {item.description}
                      </span>
                    </div>

                    <div
                      className={styles.authorCol}
                      data-catalog-column="author"
                    >
                      <div className={styles.avatar}>{item.authorInitials}</div>

                      <span className={styles.authorName} title={item.author}>
                        {item.author}
                      </span>
                    </div>

                    <div data-catalog-column="subject">
                      <span
                        className={styles.subjectTag}
                        data-subject={subjectLook(item.subject).theme}
                      >
                        {item.subject}
                      </span>
                    </div>

                    {/* Значок и название пространства */}
                    <div data-catalog-column="space">
                      <button
                        type="button"
                        disabled={!item.space}
                        title={item.spaceName}
                        onClick={() => setSpacePreview(item.space ?? null)}
                        className={`${styles.spaceBadge} ${
                          styles[item.spaceLook.theme]
                        }`}
                      >
                        <SpaceIcon
                          size={14}
                          strokeWidth={2}
                          aria-hidden="true"
                        />

                        <span>{item.spaceName}</span>
                      </button>
                    </div>

                    <div className={styles.dateCol} data-catalog-column="date">
                      <Calendar size={14} />
                      <span>{item.date}</span>
                    </div>

                    <div
                      className={styles.metaCol}
                      data-catalog-column="size"
                      title={
                        item.page_count == null
                          ? undefined
                          : [`${item.page_count} стр.`, item.size]
                              .filter(Boolean)
                              .join(' · ')
                      }
                    >
                      {sortingBySize || item.page_count == null
                        ? (item.size ?? '—')
                        : `${item.page_count} стр.`}
                    </div>

                    <div
                      className={styles.metaCol}
                      data-catalog-column="additions"
                    >
                      <Users size={14} />
                      <span>{item.additions}</span>
                    </div>

                    {/* Добавление в пространство */}
                    <div
                      className={`${styles.linkWrapper} ${
                        linkMenuId === item.id ? styles.linkWrapperOpen : ''
                      }`}
                      ref={linkMenuId === item.id ? linkMenuRef : null}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && linkMenuId === item.id) {
                          event.preventDefault()
                          closeLinkMenu()
                          event.currentTarget.querySelector('button')?.focus()
                        }
                      }}
                    >
                      <button
                        type="button"
                        className={styles.addButton}
                        title="Добавить себе"
                        aria-label="Добавить материал в пространство"
                        aria-expanded={linkMenuId === item.id}
                        aria-controls={
                          linkMenuId === item.id
                            ? `catalog-link-${item.id}`
                            : undefined
                        }
                        onClick={() => {
                          if (linkMenuId === item.id) closeLinkMenu()
                          else setLinkMenuId(item.id)
                        }}
                      >
                        <Plus size={20} aria-hidden="true" />
                      </button>

                      {linkMenuId === item.id && (
                        <CatalogMaterialLinkMenu
                          material={item}
                          spaces={ownSpaces}
                          loadingSpaces={ownSpacesQuery.isPending}
                          spacesError={ownSpacesQuery.error?.message}
                          retrySpaces={() => void ownSpacesQuery.refetch()}
                          linking={linking}
                          onLink={(space) => handleLink(item.id, space)}
                        />
                      )}
                    </div>
                  </div>
                )
              })}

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
            </div>
          </div>
          <div ref={catalogEnd} aria-hidden="true" />
        </div>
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
              subjects.find((subject) => subject.id === spacePreview.subject_id)
                ?.name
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
      </main>
    </div>
  )
}
