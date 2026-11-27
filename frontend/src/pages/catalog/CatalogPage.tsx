
import { useMemo, useState, useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Plus,
  Calendar,
  Users,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Check,
} from 'lucide-react'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { Header } from '@/components/Header/Header'
import { SearchEmptyState } from '@/shared/ui/SearchEmptyState'
import {
  addExistingMaterial,
  DATA_CHANGED_EVENT,
  downloadMaterial,
  getCatalog,
  materialFormat,
  notifyDataChanged,
  type CatalogSort,
  type MaterialDto,
  type MaterialPage,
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
import styles from './CatalogPage.module.scss'

type SortType = CatalogSort

const sortOptions = [
  { value: 'date_desc', label: 'По дате загрузки (сначала новые)' },
  { value: 'date_asc', label: 'По дате загрузки (сначала старые)' },
  { value: 'title_asc', label: 'По названию (А — Я)' },
  { value: 'title_desc', label: 'По названию (Я — А)' },
  { value: 'popular', label: 'По популярности' },
  { value: 'size', label: 'По объёму' },
] as const

export function CatalogPage() {
  const [params] = useSearchParams()
  const spaceId = params.get('space_id') ?? undefined

  const [activeFilter, setActiveFilter] = useState('Все')
  const [search, setSearch] = useState('')
  const [sortType, setSortType] = useState<SortType>('date_desc')
  const [isSortOpen, setIsSortOpen] = useState(false)

  const sortRef = useRef<HTMLDivElement>(null)
  const linkMenuRef = useRef<HTMLDivElement>(null)

  const [pagination, setPagination] = useState({
    scope: spaceId,
    page: 1,
  })

  const currentPage =
    pagination.scope === spaceId ? pagination.page : 1

  const setCurrentPage = (page: number) => {
    setPagination({ scope: spaceId, page })
  }

  const ITEMS_PER_PAGE = 5

  const [linkMenuId, setLinkMenuId] = useState<string | null>(null)

  const [ownSpaces, setOwnSpaces] = useState<SpaceDto[]>([])
  const [allSpaces, setAllSpaces] = useState<SpaceDto[]>([])
  const [subjects, setSubjects] = useState<SubjectDto[]>([])

  const [page, setPage] = useState<MaterialPage>({
    items: [],
    total: 0,
    limit: ITEMS_PER_PAGE,
    offset: 0,
  })

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [linking, setLinking] = useState(false)

  const linkingRef = useRef(false)

  const [revision, setRevision] = useState(0)

  // Загружаем пространства и предметы.
  useEffect(() => {
    const controller = new AbortController()
    const signal = controller.signal

    Promise.all([
      getMySpaces(signal),
      getPublicSpaces(signal),
      getSubscribedSpaces(signal),
      getSubjects(signal),
      getCatalog(
        { space_id: spaceId, limit: 1 },
        signal
      ),
    ])
      .then(
        ([
          own,
          publicSpaces,
          subscribedSpaces,
          subjectList
        ]) => {
          if (signal.aborted) return

          setOwnSpaces(own)

          // Убираем дубли пространств по ID.
          const uniqueSpaces = new Map<string, SpaceDto>(
            [
              ...own,
              ...publicSpaces,
              ...subscribedSpaces,
            ].map((space) => [space.id, space] as const)
          )

          setAllSpaces(Array.from(uniqueSpaces.values()))

          setSubjects(subjectList)
        }
      )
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

  // Загрузка материалов с учётом фильтров и пагинации.
  useEffect(() => {
    const controller = new AbortController()

    const timer = setTimeout(
      () => {
        setLoading(true)
        setError('')

        getCatalog(
          {
            space_id: spaceId,
            subject_id:
              activeFilter === 'Все'
                ? undefined
                : activeFilter,
            search: search.trim() || undefined,
            sort: sortType,
            limit: ITEMS_PER_PAGE,
            offset: (currentPage - 1) * ITEMS_PER_PAGE,
          },
          controller.signal
        )
          .then((result) => {
            if (controller.signal.aborted) return

            const lastPage = Math.max(
              1,
              Math.ceil(result.total / ITEMS_PER_PAGE)
            )

            if (currentPage > lastPage) {
              setPagination({
                scope: spaceId,
                page: lastPage,
              })
            }

            setPage(result)
          })
          .catch((reason) => {
            if (!controller.signal.aborted) {
              setError(
                reason instanceof Error
                  ? reason.message
                  : 'Не удалось загрузить материалы'
              )
            }
          })
          .finally(() => {
            if (!controller.signal.aborted) {
              setLoading(false)
            }
          })
      },
      search.trim() ? 250 : 0
    )

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [
    spaceId,
    activeFilter,
    search,
    sortType,
    currentPage,
    revision,
  ])

  // Автоматическое обновление после добавления материалов.
  useEffect(() => {
    const refresh = () => {
      setRevision((value) => value + 1)
    }

    window.addEventListener(DATA_CHANGED_EVENT, refresh)

    return () => {
      window.removeEventListener(DATA_CHANGED_EVENT, refresh)
    }
  }, [])

  // Закрытие меню при нажатии вне него.
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node

      if (
        sortRef.current &&
        !sortRef.current.contains(target)
      ) {
        setIsSortOpen(false)
      }

      if (
        linkMenuRef.current &&
        !linkMenuRef.current.contains(target)
      ) {
        setLinkMenuId(null)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)

    return () => {
      document.removeEventListener(
        'mousedown',
        handleClickOutside
      )
    }
  }, [])

  const handleSearchChange = (value: string) => {
    setSearch(value)
    setCurrentPage(1)
  }

  const handleFilterChange = (filter: string) => {
    setActiveFilter(filter)
    setCurrentPage(1)
  }

  // Добавление материала в выбранное пространство.
  async function handleLink(
    materialId: string,
    space: SpaceDto
  ) {
    if (linkingRef.current) return

    linkingRef.current = true
    setLinking(true)

    try {
      await addExistingMaterial(space.id, materialId)

      notifyDataChanged()

      window.alert(
        `Материал добавлен в пространство «${space.title}»`
      )

      setLinkMenuId(null)
    } catch (reason) {
      window.alert(
        reason instanceof Error
          ? reason.message
          : 'Не удалось добавить материал'
      )
    } finally {
      linkingRef.current = false
      setLinking(false)
    }
  }

  // Скачивание материала.
  async function handleDownload(material: MaterialDto) {
    try {
      await downloadMaterial(material)
    } catch (reason) {
      window.alert(
        reason instanceof Error
          ? reason.message
          : 'Не удалось скачать файл'
      )
    }
  }

  // Подготавливаем данные для таблицы.
  const paginatedItems = useMemo(() => {
    const subjectNames = new Map(
      subjects.map((subject) => [
        subject.id,
        subject.name,
      ])
    )

    const spaceNames = new Map<string, SpaceDto>(
      allSpaces.map((space) => [
        space.id,
        space,
      ] as const)
    )

    return page.items.map((material) => {
      const author = material.authors || '—'

      const space = spaceNames.get(material.space_id)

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

        subject:
          subjectNames.get(material.subject_id) || '—',

        spaceName: space?.title || '—',

        spaceLook: spaceAppearance,

        date: new Date(
          material.created_at
        ).toLocaleDateString('ru-RU'),

        pages: material.page_count ?? '—',

        additions: material.additions_count,
      }
    })
  }, [page.items, subjects, allSpaces])

  const totalPages = Math.ceil(
    page.total / ITEMS_PER_PAGE
  )

  const pageStart = Math.max(
    1,
    Math.min(currentPage - 2, totalPages - 4)
  )

  const showEmptyResults = !loading && !error && page.items.length === 0
  const statusText = loading ? 'Загрузка…' : error

  const selectedSpace = allSpaces.find(
    (space) => space.id === spaceId
  )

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
              ? `Материалы пространства «${selectedSpace?.title ?? '…'}»`
              : 'Общий каталог'}
          </h1>

          {/* Фильтры и сортировка */}
          <div className={styles.toolbar}>
            <div className={styles.filters}>
              <button
                type="button"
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
                  className={`${styles.filter} ${styles[subjectLook(subject.name).theme]
                    } ${activeFilter === subject.id
                      ? styles.filterActive
                      : ''
                    }`}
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
              >
                <ArrowUpDown size={16} />
                {sortOptions.find((option) => option.value === sortType)?.label}
                <ChevronLeft
                  size={16}
                  className={
                    isSortOpen
                      ? styles.arrowUp
                      : styles.arrowDown
                  }
                />
              </button>

              {isSortOpen && (
                <div className={styles.sortDropdown}>
                  {sortOptions.map((option) => (
                    <button
                      type="button"
                      key={option.value}
                      className={`${styles.sortOption
                        } ${sortType === option.value
                          ? styles.sortOptionActive
                          : ''
                        }`}
                      onClick={() => {
                        setSortType(option.value)
                        setCurrentPage(1)
                        setIsSortOpen(false)
                      }}
                    >
                      {sortType === option.value && (
                        <Check
                          size={16}
                          className={styles.checkIcon}
                        />
                      )}

                      <span
                        className={
                          sortType !== option.value
                            ? styles.optionTextHidden
                            : ''
                        }
                      >
                        {option.label}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Таблица материалов */}
          <div className={`${styles.tableWrapper} ${showEmptyResults ? styles.emptyTable : ''}`}>
            <div className={styles.tableHeader}>
              <span>ФОРМАТ</span>
              <span>НАЗВАНИЕ МАТЕРИАЛА</span>
              <span>АВТОР</span>
              <span>ПРЕДМЕТ / РАЗДЕЛ</span>
              <span>ПРОСТРАНСТВО</span>
              <span>ДАТА ЗАГРУЗКИ ↓</span>
              <span>ОБЪЁМ ↓</span>
              <span>ДОБАВЛЕНИЯ ↓</span>
              <span></span>
            </div>

            <div className={styles.list}>
              {paginatedItems.map((item) => {
                const SpaceIcon = item.spaceLook.icon

                return (
                  <div
                    key={item.id}
                    className={styles.row}
                  >
                    <div
                      className={`${styles.format
                        } ${styles[item.format.toLowerCase()]
                        }`}
                    >
                      {item.format}
                    </div>

                    <div className={styles.titleCol}>
                      <span
                        className={styles.title}
                        role="button"
                        tabIndex={0}
                        title="Скачать материал"
                        onClick={() =>
                          void handleDownload(item)
                        }
                        onKeyDown={(event) => {
                          if (
                            event.key === 'Enter' ||
                            event.key === ' '
                          ) {
                            event.preventDefault()
                            void handleDownload(item)
                          }
                        }}
                      >
                        {item.title}
                      </span>

                      <span className={styles.description}>
                        {item.description}
                      </span>
                    </div>

                    <div className={styles.authorCol}>
                      <div className={styles.avatar}>
                        {item.authorInitials}
                      </div>

                      <span className={styles.authorName}>
                        {item.author}
                      </span>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'flex-start',
                        minWidth: 0,
                      }}
                    >
                      <span
                        className={`${styles.subjectTag
                          } ${styles[subjectLook(item.subject).theme]
                          }`}
                      >
                        {item.subject}
                      </span>
                    </div>

                    {/* Значок и название пространства */}
                    <div>
                      <span
                        className={`${styles.spaceBadge
                          } ${styles[item.spaceLook.theme]
                          }`}
                      >
                        <SpaceIcon
                          size={14}
                          strokeWidth={2}
                          aria-hidden="true"
                        />

                        <span>{item.spaceName}</span>
                      </span>
                    </div>

                    <div className={styles.dateCol}>
                      <Calendar size={14} />
                      <span>{item.date}</span>
                    </div>

                    <div className={styles.metaCol}>
                      {item.pages} стр.
                    </div>

                    <div className={styles.metaCol}>
                      <Users size={14} />
                      <span>{item.additions}</span>
                    </div>

                    {/* Добавление в пространство */}
                    <div
                      className={`${styles.linkWrapper
                        } ${linkMenuId === item.id
                          ? styles.linkWrapperOpen
                          : ''
                        }`}
                      ref={
                        linkMenuId === item.id
                          ? linkMenuRef
                          : null
                      }
                    >
                      <button
                        type="button"
                        className={styles.addButton}
                        title="Добавить себе"
                        aria-label="Добавить материал в пространство"
                        aria-expanded={linkMenuId === item.id}
                        onClick={() =>
                          setLinkMenuId(
                            linkMenuId === item.id
                              ? null
                              : item.id
                          )
                        }
                      >
                        <Plus size={20} />
                      </button>

                      {linkMenuId === item.id && (
                        <div className={styles.linkDropdown}>
                          <span
                            className={styles.linkDropdownTitle}
                          >
                            {ownSpaces.length
                              ? 'Добавить в пространство:'
                              : 'Сначала создайте своё пространство'}
                          </span>

                          {ownSpaces.map((space) => (
                            <button
                              type="button"
                              key={space.id}
                              className={styles.linkSpaceItem}
                              disabled={linking}
                              onClick={() =>
                                void handleLink(item.id, space)
                              }
                            >
                              {space.title}
                            </button>
                          ))}
                        </div>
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

          {/* Пагинация */}
          <div className={styles.footer}>
            <span className={styles.paginationText}>
              Показано {paginatedItems.length} из {page.total}{' '}
              {spaceId
                ? 'материалов пространства'
                : 'публичных материалов'}
            </span>

            <div className={styles.pagination}>
              <button
                type="button"
                className={styles.pageBtn}
                disabled={currentPage <= 1 || loading}
                onClick={() =>
                  setCurrentPage(currentPage - 1)
                }
              >
                <ChevronLeft size={16} />
                Назад
              </button>

              {Array.from(
                { length: Math.min(totalPages, 5) },
                (_, index) => pageStart + index
              ).map((pageNumber) => (
                <button
                  type="button"
                  key={pageNumber}
                  className={`${styles.pageBtn
                    } ${currentPage === pageNumber
                      ? styles.pageActive
                      : ''
                    }`}
                  onClick={() =>
                    setCurrentPage(pageNumber)
                  }
                >
                  {pageNumber}
                </button>
              ))}

              <button
                type="button"
                className={styles.pageBtn}
                disabled={
                  currentPage >= totalPages || loading
                }
                onClick={() =>
                  setCurrentPage(currentPage + 1)
                }
              >
                Вперед
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
