import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Globe,
  Lock,
  MoreVertical,
  Pencil,
  Trash2,
} from 'lucide-react'
import { toast } from '@/shared/ui/toasts'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { Header } from '@/components/Header/Header'
import { MaterialPreview } from '@/shared/ui/lazyDialogs'
import { showError, useErrorToast } from '@/shared/ui/errorNoticeEvents'
import { confirmAction, promptSpaceName } from '@/shared/ui/actionDialogs'
import {
  exportSpaceSummary,
  generateSpaceSummary,
} from '@/shared/api/summaries'
import { generateSpaceTest } from '@/shared/api/tests'
import {
  deleteSpace,
  getPublicSpacePreview,
  getSpace,
  updateSpace,
  type SpaceUpdateDto,
  type SpaceDetailsDto,
} from '@/shared/api/spaces'
import {
  materialFormat,
  notifyDataChanged,
  removeMaterialFromSpace,
  type MaterialDto,
} from '@/shared/api/materials'
import { subjectLook } from '@/shared/subjects'
import { SpaceLabel } from '@/shared/ui/SpaceLabel'
import { formatSize } from '@/shared/lib/formatSize'
import { useSession } from '@/shared/auth/useSession'
import { recordSpaceVisit } from '@/shared/spaceVisits'
import { ownMaterialsQueryKey } from '@/shared/useOwnMaterials'
import { spaceMaterialsQuery, subjectsQuery } from '@/shared/workspaceQueries'
import { SpaceSkeleton } from './SpaceSkeleton'
import type { TestGenerationSettings } from './TestGenerationModal'
import styles from './SpaceDetailPage.module.scss'

const DeleteMaterialDialog = lazy(() =>
  import('@/pages/materials/DeleteMaterialDialog').then(
    ({ DeleteMaterialDialog }) => ({ default: DeleteMaterialDialog })
  )
)
const TestGenerationModal = lazy(() =>
  import('./TestGenerationModal').then(({ TestGenerationModal }) => ({
    default: TestGenerationModal,
  }))
)

interface SpaceTestDto {
  id: string
  title: string
  questions_count: number | '—'
  difficulty: string
  duration_minutes: number | '—'
}

interface VisibleMaterial {
  material: MaterialDto
  position: 'left' | 'center' | 'right'
}

export function SpaceDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [params] = useSearchParams()
  const isPublicView = params.get('view') === 'public'
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { session } = useSession()
  const userId = session?.user.id

  const [search, setSearch] = useState('')
  const [activeMaterialId, setActiveMaterialId] = useState<string | null>(null)
  const [preview, setPreview] = useState<MaterialDto | null>(null)
  const [deletingMaterial, setDeletingMaterial] = useState<MaterialDto | null>(
    null
  )
  const [openMenuKey, setOpenMenuKey] = useState<string | null>(null)
  const openMenuRef = useRef<HTMLDivElement>(null)
  const [isTestModalOpen, setIsTestModalOpen] = useState(false)

  const [slideDirection, setSlideDirection] = useState<'next' | 'previous'>(
    'next'
  )
  const [slideKey, setSlideKey] = useState(0)

  useEffect(() => {
    if (!openMenuKey) return

    function closeOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !openMenuRef.current?.contains(event.target)
      ) {
        setOpenMenuKey(null)
      }
    }

    document.addEventListener('pointerdown', closeOutside, true)
    return () => document.removeEventListener('pointerdown', closeOutside, true)
  }, [openMenuKey])

  const spaceQuery = useQuery({
    queryKey: isPublicView ? ['space', id, 'public'] : ['space', id],
    queryFn: ({ signal }) =>
      isPublicView ? getPublicSpacePreview(id!, signal) : getSpace(id!, signal),
    enabled: Boolean(id),
  })

  const materialsQuery = useQuery({
    ...spaceMaterialsQuery(id ?? ''),
    enabled: Boolean(id),
  })

  const subjectList = useQuery(subjectsQuery)

  const testsQuery = spaceQuery

  const space = spaceQuery.data
  const viewedSpaceId = space?.id
  useEffect(() => {
    if (userId && viewedSpaceId && !spaceQuery.isError) {
      recordSpaceVisit(userId, viewedSpaceId)
    }
  }, [userId, viewedSpaceId, spaceQuery.isError])

  const subjects = subjectList.data ?? []
  const allMaterials = useMemo(
    () => materialsQuery.data ?? [],
    [materialsQuery.data]
  )
  const tests: SpaceTestDto[] = (space?.tests ?? []).map((test) => ({
    id: test.id,
    title: test.title,
    questions_count: test.questions_count ?? '—',
    difficulty: test.difficulty
      ? { easy: 'Лёгкий', medium: 'Средний', hard: 'Сложный' }[test.difficulty]
      : '—',
    // Продолжительность сервером не задаётся; не придумываем значение.
    duration_minutes: '—',
  }))
  const summary = space?.space_summary?.summary.content ?? ''
  const summaryReady = Boolean(space?.space_summary)

  const currentSubject = subjects.find(
    (subject) => subject.id === space?.subject_id
  )

  const currentSubjectLook = subjectLook(currentSubject?.name)
  const SpaceIcon = currentSubjectLook.icon

  const activeIndex = useMemo(() => {
    if (allMaterials.length === 0) return 0

    const index = allMaterials.findIndex(
      (material) => material.id === activeMaterialId
    )

    return index >= 0 ? index : 0
  }, [allMaterials, activeMaterialId])

  const visibleMaterials = useMemo<VisibleMaterial[]>(() => {
    if (allMaterials.length === 0) return []

    if (allMaterials.length === 1) {
      return [
        {
          material: allMaterials[0],
          position: 'center',
        },
      ]
    }

    const leftIndex =
      (activeIndex - 1 + allMaterials.length) % allMaterials.length

    const rightIndex = (activeIndex + 1) % allMaterials.length

    return [
      {
        material: allMaterials[leftIndex],
        position: 'left',
      },
      {
        material: allMaterials[activeIndex],
        position: 'center',
      },
      {
        material: allMaterials[rightIndex],
        position: 'right',
      },
    ]
  }, [allMaterials, activeIndex])

  useErrorToast(spaceQuery.error, 'Не удалось загрузить пространство')
  useErrorToast(
    materialsQuery.error,
    'Не удалось загрузить материалы пространства'
  )

  const summaryMutation = useMutation({
    mutationFn: () => generateSpaceSummary(id!),
    onMutate: () => {
      toast.info('Генерация ИИ-выжимки запущена', {
        description: 'Выжимка появится в этом пространстве после обработки.',
      })
    },

    onSuccess: (result) => {
      queryClient.setQueryData<SpaceDetailsDto>(['space', id], (current) =>
        current ? { ...current, space_summary: result } : current
      )
      toast.success('Выжимка сформирована')
    },

    onError: (error: Error) => {
      showError(
        error.message || 'Попробуйте ещё раз',
        'Не удалось сформировать выжимку'
      )
    },
  })

  const testMutation = useMutation({
    mutationFn: (settings: TestGenerationSettings) =>
      generateSpaceTest(id!, {
        material_ids: settings.materialIds,
        count: settings.questionsCount,
        types: settings.questionTypes,
        difficulty: settings.difficulty,
      }),
    onMutate: () => {
      toast.info('Генерация теста запущена', {
        description: 'Тест появится в списке после обработки.',
      })
    },

    onSuccess: async () => {
      setIsTestModalOpen(false)

      await queryClient.invalidateQueries({
        queryKey: ['space', id],
      })

      toast.success('Тест сгенерирован')
    },

    onError: (error: Error) => {
      showError(
        error.message || 'Попробуйте ещё раз',
        'Не удалось сгенерировать тест'
      )
    },
  })

  const updateMutation = useMutation({
    mutationFn: (data: SpaceUpdateDto) => updateSpace(id!, data),

    onSuccess: () => {
      notifyDataChanged('spaces')

      toast.success('Пространство обновлено')
    },

    onError: (error: Error) => {
      showError(error.message || 'Не удалось обновить пространство')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => deleteSpace(id!),

    onSuccess: () => {
      notifyDataChanged('spaces')
      toast.success('Пространство удалено')
      navigate('/spaces')
    },

    onError: (error: Error) => {
      showError(error.message || 'Не удалось удалить пространство')
    },
  })

  const removeMutation = useMutation({
    mutationFn: (materialId: string) =>
      removeMaterialFromSpace(id!, materialId),

    onMutate: async (materialId) => {
      if (
        allMaterials.find((material) => material.id === materialId)
          ?.space_id === id
      ) {
        throw new Error(
          'Исходный материал нельзя отвязать от его пространства. Здесь можно убрать только добавленный материал.'
        )
      }
      await queryClient.cancelQueries({
        queryKey: ['space-materials', id],
      })

      const previousMaterials = queryClient.getQueryData<MaterialDto[]>([
        'space-materials',
        id,
      ])

      queryClient.setQueryData<MaterialDto[]>(
        ['space-materials', id],
        (current) =>
          current?.filter((material) => material.id !== materialId) ?? []
      )

      return { previousMaterials }
    },

    onError: (error: Error, _materialId, context) => {
      if (context?.previousMaterials) {
        queryClient.setQueryData(
          ['space-materials', id],
          context.previousMaterials
        )
      }

      showError(error.message || 'Не удалось убрать материал')
    },

    onSuccess: () => {
      notifyDataChanged()
      toast.success('Материал убран из пространства')
    },
  })

  async function handleMaterialDeleted(materialId: string) {
    const ownKey = ownMaterialsQueryKey(userId)
    await Promise.all([
      queryClient.cancelQueries({ queryKey: ['space-materials', id] }),
      queryClient.cancelQueries({ queryKey: ownKey }),
    ])
    queryClient.setQueryData<MaterialDto[]>(
      ['space-materials', id],
      (materials) => materials?.filter((material) => material.id !== materialId)
    )
    queryClient.setQueryData<MaterialDto[]>(ownKey, (materials) =>
      materials?.filter((material) => material.id !== materialId)
    )
    setDeletingMaterial(null)
    if (preview?.id === materialId) setPreview(null)
    notifyDataChanged()
    toast.success('Материал удалён')
  }

  async function handleRename() {
    if (!space) return

    const title = await promptSpaceName(space.title)

    if (title?.trim() && title.trim() !== space.title) {
      updateMutation.mutate({
        title: title.trim(),
      })
    }
  }

  async function handleDownloadSummary() {
    if (!summaryReady || !id) return

    try {
      const blob = await exportSpaceSummary(id)

      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')

      anchor.href = url
      anchor.download = `${space?.title ?? 'summary'}.pdf`
      anchor.click()

      setTimeout(() => URL.revokeObjectURL(url), 1000)
      toast.success('Скачивание выжимки началось')
    } catch (error) {
      showError(
        error instanceof Error ? error.message : 'Повторите попытку.',
        'Не удалось скачать выжимку'
      )
    }
  }

  function moveActive(direction: -1 | 1) {
    if (allMaterials.length < 2) return

    const nextIndex =
      (activeIndex + direction + allMaterials.length) % allMaterials.length

    setSlideDirection(direction === 1 ? 'next' : 'previous')
    setSlideKey((current) => current + 1)
    setActiveMaterialId(allMaterials[nextIndex].id)
    setOpenMenuKey(null)
  }

  if (spaceQuery.isLoading || materialsQuery.isLoading) {
    return (
      <div className={styles.dashboard}>
        <Sidebar />
        <main className={styles.main}>
          <Header
            search={search}
            onSearchChange={setSearch}
            showGreeting={false}
          />
          <SpaceSkeleton />
        </main>
      </div>
    )
  }

  if (spaceQuery.isError || !space) {
    return (
      <div className={styles.dashboard}>
        <Sidebar />
        <main className={styles.main}>
          <Header
            search={search}
            onSearchChange={setSearch}
            showGreeting={false}
          />
          <div className={styles.errorState}>
            <p>
              {spaceQuery.error instanceof Error
                ? spaceQuery.error.message
                : 'Не удалось загрузить пространство'}
            </p>
            <button type="button" onClick={() => void spaceQuery.refetch()}>
              Повторить
            </button>
            <button type="button" onClick={() => navigate('/spaces')}>
              К пространствам
            </button>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className={styles.dashboard}>
      <Sidebar />

      <main className={styles.main}>
        <Header
          search={search}
          onSearchChange={setSearch}
          showGreeting={false}
        />

        <div className={styles.content}>
          <section className={styles.topBar}>
            <div className={styles.titleGroup}>
              <button
                className={styles.backButton}
                onClick={() => navigate('/spaces')}
              >
                <ArrowLeft size={16} />
                Пространства
              </button>

              <span
                className={styles.subjectIcon}
                data-subject={currentSubjectLook.theme}
              >
                <SpaceIcon size={20} strokeWidth={2} />
              </span>

              <h1>{space.title}</h1>
            </div>

            {!isPublicView && (
              <div className={styles.settings}>
                <button
                  type="button"
                  className={styles.iconButton}
                  title={
                    space.is_public ? 'Сделать приватным' : 'Сделать публичным'
                  }
                  aria-label={
                    space.is_public ? 'Сделать приватным' : 'Сделать публичным'
                  }
                  onClick={() =>
                    updateMutation.mutate({
                      is_public: !space.is_public,
                    })
                  }
                  disabled={updateMutation.isPending}
                >
                  {space.is_public ? <Globe size={19} /> : <Lock size={19} />}
                </button>

                <button
                  type="button"
                  className={styles.iconButton}
                  title="Изменить название"
                  aria-label="Изменить название"
                  onClick={handleRename}
                >
                  <Pencil size={19} />
                </button>

                <button
                  type="button"
                  className={styles.iconButton}
                  title="Удалить пространство"
                  aria-label="Удалить пространство"
                  onClick={async () => {
                    if (
                      await confirmAction(
                        'Удалить пространство?',
                        'Его исходные материалы и тесты будут удалены. Материалы из других пространств останутся у авторов.',
                        'Удалить пространство'
                      )
                    ) {
                      deleteMutation.mutate()
                    }
                  }}
                  disabled={deleteMutation.isPending}
                >
                  <Trash2 size={19} />
                </button>

                <button
                  className={styles.attachButton}
                  type="button"
                  onClick={() => navigate('/catalog')}
                >
                  В каталог
                </button>
              </div>
            )}
          </section>

          {/* Карусель материалов */}

          <section
            className={styles.materialSection}
            aria-label="Материалы пространства"
          >
            <div className={styles.carouselWrapper}>
              <button
                className={styles.carouselArrow}
                onClick={() => moveActive(-1)}
                aria-label="Предыдущий материал"
                disabled={allMaterials.length < 2}
              >
                <ChevronLeft size={20} />
              </button>

              <div
                className={`${styles.carousel} ${
                  allMaterials.length > 0 ? styles.hasMaterials : ''
                }`}
              >
                {allMaterials.length === 0 ? (
                  <div className={styles.noMaterials}>
                    В пространстве пока нет материалов.
                    {!isPublicView &&
                      ' Перейдите в каталог, чтобы добавить файл.'}
                  </div>
                ) : (
                  <div
                    key={slideKey}
                    className={`${styles.carouselTrack} ${
                      slideDirection === 'next'
                        ? styles.slideNext
                        : styles.slidePrevious
                    }`}
                  >
                    {visibleMaterials.map(({ material, position }) => {
                      const format = materialFormat(material.file_type)
                      const menuKey = `${position}:${material.id}`
                      const isMenuOpen = openMenuKey === menuKey
                      const isOriginal = material.space_id === id
                      const canDeleteOriginal =
                        isOriginal &&
                        material.user_id === userId &&
                        space?.user_id === userId

                      return (
                        <article
                          key={position}
                          className={`
                                                            ${styles.materialCard}
                                                            ${styles[position]}
                                                            ${
                                                              position ===
                                                              'center'
                                                                ? styles.activeCard
                                                                : ''
                                                            }
                                                        `}
                          data-format={format.toLowerCase()}
                          onClick={() => {
                            setOpenMenuKey(null)
                            setPreview(material)
                          }}
                        >
                          <span
                            className={styles.fileFormat}
                            aria-hidden="true"
                          >
                            {format}
                          </span>

                          <div className={styles.cardContent} key={material.id}>
                            <div className={styles.cardHeader}>
                              <div className={styles.cardTitleBlock}>
                                <h3>
                                  <button
                                    type="button"
                                    className={styles.previewTitle}
                                    onClick={(event) => {
                                      event.stopPropagation()
                                      setOpenMenuKey(null)
                                      setPreview(material)
                                    }}
                                  >
                                    {material.title}
                                  </button>
                                </h3>
                              </div>

                              {!isPublicView &&
                                (!isOriginal || canDeleteOriginal) && (
                                  <div
                                    ref={isMenuOpen ? openMenuRef : null}
                                    className={styles.menuWrapper}
                                  >
                                    <button
                                      type="button"
                                      className={styles.moreButton}
                                      aria-label={`Меню материала ${material.title}`}
                                      aria-expanded={isMenuOpen}
                                      onClick={(event) => {
                                        event.stopPropagation()

                                        setOpenMenuKey((current) =>
                                          current === menuKey ? null : menuKey
                                        )
                                      }}
                                    >
                                      <MoreVertical size={19} />
                                    </button>

                                    {isMenuOpen && (
                                      <div className={styles.contextMenu}>
                                        <button
                                          type="button"
                                          className={styles.removeButton}
                                          disabled={removeMutation.isPending}
                                          onClick={async (event) => {
                                            event.stopPropagation()

                                            setOpenMenuKey(null)

                                            if (canDeleteOriginal) {
                                              setDeletingMaterial(material)
                                              return
                                            }
                                            if (
                                              await confirmAction(
                                                'Убрать материал из пространства?',
                                                undefined,
                                                'Убрать из пространства',
                                                {
                                                  dashboard: true,
                                                  danger: true,
                                                  layout: 'detach-material',
                                                  details: (
                                                    <>
                                                      <div
                                                        className={
                                                          styles.detachDocument
                                                        }
                                                      >
                                                        <span
                                                          data-format={materialFormat(
                                                            material.file_type
                                                          ).toLowerCase()}
                                                        >
                                                          {materialFormat(
                                                            material.file_type
                                                          )}
                                                        </span>
                                                        <div>
                                                          <strong>
                                                            {material.title}
                                                          </strong>
                                                          <small>
                                                            Пространство:{' '}
                                                            <SpaceLabel
                                                              title={
                                                                space.title
                                                              }
                                                              subject={
                                                                currentSubject?.name
                                                              }
                                                            />
                                                            {material.file_size_bytes !=
                                                            null
                                                              ? ' • ' +
                                                                formatSize(
                                                                  material.file_size_bytes
                                                                )
                                                              : ''}
                                                          </small>
                                                        </div>
                                                      </div>
                                                      <div
                                                        className={
                                                          styles.detachExplanation
                                                        }
                                                      >
                                                        <strong>
                                                          Что произойдёт после
                                                          подтверждения:
                                                        </strong>
                                                        <ul>
                                                          <li>
                                                            Файл будет отвязан
                                                            только от
                                                            пространства «
                                                            {space.title}».
                                                          </li>
                                                          <li>
                                                            Исходный файл и его
                                                            связи с другими
                                                            пространствами
                                                            сохранятся, если они
                                                            ещё существуют.
                                                          </li>
                                                        </ul>
                                                      </div>
                                                    </>
                                                  ),
                                                }
                                              )
                                            ) {
                                              removeMutation.mutate(material.id)
                                            }
                                          }}
                                        >
                                          <Trash2 size={16} />
                                          {canDeleteOriginal
                                            ? 'Удалить материал'
                                            : 'Убрать из пространства'}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}
                            </div>

                            <span className={styles.cardAuthor}>
                              {material.authors || 'Автор не указан'}
                            </span>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                )}
              </div>

              <button
                className={styles.carouselArrow}
                onClick={() => moveActive(1)}
                aria-label="Следующий материал"
                disabled={allMaterials.length < 2}
              >
                <ChevronRight size={20} />
              </button>
            </div>

            <span className={styles.carouselCounter}>
              {allMaterials.length
                ? `${activeIndex + 1} из ${allMaterials.length}`
                : '0 материалов'}
            </span>
          </section>

          {/* Выжимка */}

          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <h2>Выжимка</h2>

              {!isPublicView && (
                <div className={styles.sectionActions}>
                  <button
                    className={styles.generateButton}
                    onClick={() => summaryMutation.mutate()}
                    disabled={
                      summaryMutation.isPending || allMaterials.length === 0
                    }
                  >
                    {summaryMutation.isPending
                      ? 'Генерация...'
                      : 'Сгенерировать выжимку'}
                  </button>

                  <button
                    className={styles.downloadButton}
                    onClick={() => void handleDownloadSummary()}
                    disabled={!summaryReady}
                  >
                    <Download size={16} />
                    Скачать
                  </button>
                </div>
              )}
            </div>

            <div className={styles.summaryBox}>
              {summaryMutation.isPending ? (
                <div className={styles.summaryLoading}>
                  <span>Генерация выжимки...</span>
                </div>
              ) : summaryReady ? (
                <div className={styles.summaryText}>{summary}</div>
              ) : (
                <div className={styles.summaryPlaceholder}>
                  <p>Здесь появится ИИ-выжимка по материалам пространства.</p>
                </div>
              )}
            </div>
          </section>

          {/* Тестирование */}

          <section className={styles.section}>
            <div className={styles.sectionHeader}>
              <h2>Тестирование</h2>

              {!isPublicView && (
                <button
                  className={styles.addTestButton}
                  onClick={() => setIsTestModalOpen(true)}
                  disabled={testMutation.isPending || allMaterials.length === 0}
                >
                  + Сгенерировать тест
                </button>
              )}
            </div>

            <div className={styles.testsList}>
              {testsQuery.isLoading ? (
                <>
                  <div className={styles.skeletonTest} />
                  <div className={styles.skeletonTest} />
                </>
              ) : tests.length === 0 ? (
                <div className={styles.emptyTests}>
                  Тесты пока не созданы.
                  {!isPublicView &&
                    ' Сгенерируйте первый тест по материалам пространства.'}
                </div>
              ) : (
                tests.map((test) => (
                  <div className={styles.testRow} key={test.id}>
                    <div className={styles.testTitle}>
                      <FileText size={17} />
                      <strong>{test.title}</strong>
                      <span>({test.questions_count} вопросов)</span>
                    </div>

                    <div className={styles.testInfo}>
                      Сложность: {test.difficulty}
                      {' · '}
                      {test.duration_minutes} мин
                    </div>

                    <button
                      className={styles.passButton}
                      onClick={() =>
                        navigate(`/tests/${encodeURIComponent(test.id)}`)
                      }
                    >
                      Пройти тест
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>

          <Suspense fallback={null}>
            {isTestModalOpen && (
              <TestGenerationModal
                isOpen
                onClose={() => setIsTestModalOpen(false)}
                materials={allMaterials}
                isGenerating={testMutation.isPending}
                onGenerate={(settings) => testMutation.mutate(settings)}
              />
            )}
            {preview && (
              <MaterialPreview
                material={preview}
                onClose={() => setPreview(null)}
              />
            )}
            {deletingMaterial && (
              <DeleteMaterialDialog
                material={deletingMaterial}
                subject={
                  subjects.find(
                    (subject) => subject.id === deletingMaterial.subject_id
                  )?.name
                }
                onClose={() => setDeletingMaterial(null)}
                onDeleted={handleMaterialDeleted}
              />
            )}
          </Suspense>
        </div>
      </main>
    </div>
  )
}
