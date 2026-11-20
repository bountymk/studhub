
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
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
import { toast } from 'sonner'
import { Sidebar } from '@/components/Sidebar/Sidebar'
import { Header } from '@/components/Header/Header'
import { ApiError, api, apiBlob } from '@/shared/api/http'
import {
    deleteSpace,
    getSpace,
    getSubjects,
    updateSpace,
    type SpaceUpdateDto,
} from '@/shared/api/spaces'
import {
    getMaterials,
    materialFormat,
    notifyDataChanged,
    removeMaterialFromSpace,
    type MaterialDto,
} from '@/shared/api/materials'
import { subjectLook } from '@/shared/subjects'
import { SpaceSkeleton } from './SpaceSkeleton'
import styles from './SpaceDetailPage.module.scss'

interface SpaceTestDto {
    id: string
    title: string
    questions_count: number
    difficulty: string
    duration_minutes: number
}

interface SummaryDto {
    summary: string
}

interface VisibleMaterial {
    material: MaterialDto
    position: 'left' | 'center' | 'right'
}

export function SpaceDetailPage() {
    const { id } = useParams<{ id: string }>()
    const navigate = useNavigate()
    const queryClient = useQueryClient()

    const [search, setSearch] = useState('')
    const [activeMaterialId, setActiveMaterialId] = useState<string | null>(null)
    const [openMenuId, setOpenMenuId] = useState<string | null>(null)
    const [summary, setSummary] = useState('')
    const [summaryReady, setSummaryReady] = useState(false)

    const [slideDirection, setSlideDirection] = useState<'next' | 'previous'>('next')
    const [slideKey, setSlideKey] = useState(0)

    const spaceQuery = useQuery({
        queryKey: ['space', id],
        queryFn: ({ signal }) => getSpace(id!, signal),
        enabled: Boolean(id),
    })

    const materialsQuery = useQuery({
        queryKey: ['space-materials', id],
        queryFn: ({ signal }) => getMaterials(id, signal),
        enabled: Boolean(id),
    })

    const subjectsQuery = useQuery({
        queryKey: ['subjects'],
        queryFn: ({ signal }) => getSubjects(signal),
    })

    const testsQuery = useQuery({
        queryKey: ['space-tests', id],
        queryFn: async ({ signal }) => {
            try {
                return await api<SpaceTestDto[]>(
                    `/spaces/${encodeURIComponent(id!)}/tests`,
                    { signal },
                )
            } catch (error) {
                if (error instanceof ApiError && error.status === 404) {
                    return []
                }

                throw error
            }
        },
        enabled: Boolean(id),
        retry: false,
    })

    const space = spaceQuery.data
    const subjects = subjectsQuery.data ?? []
    const allMaterials = materialsQuery.data ?? []
    const tests = testsQuery.data ?? []

    const currentSubject = subjects.find(
        (subject) => subject.id === space?.subject_id,
    )

    const SpaceIcon = subjectLook(currentSubject?.name).icon

    useEffect(() => {
        if (allMaterials.length === 0) {
            setActiveMaterialId(null)
            return
        }

        if (
            !activeMaterialId ||
            !allMaterials.some((material) => material.id === activeMaterialId)
        ) {
            setActiveMaterialId(allMaterials[0].id)
        }
    }, [allMaterials, activeMaterialId])

    const activeIndex = Math.max(
        0,
        allMaterials.findIndex(
            (material) => material.id === activeMaterialId,
        ),
    )

    const visibleMaterials = useMemo<VisibleMaterial[]>(() => {
        const length = allMaterials.length

        if (length === 0) return []

        if (length === 1) {
            return [
                {
                    material: allMaterials[0],
                    position: 'center',
                },
            ]
        }

        if (length === 2) {
            const previousMaterial = allMaterials[(activeIndex + 1) % length]

            return [
                {
                    material: previousMaterial,
                    position: 'left',
                },
                {
                    material: allMaterials[activeIndex],
                    position: 'center',
                },
                {
                    material: previousMaterial,
                    position: 'right',
                },
            ]
        }

        return [
            {
                material: allMaterials[(activeIndex - 1 + length) % length],
                position: 'left',
            },
            {
                material: allMaterials[activeIndex],
                position: 'center',
            },
            {
                material: allMaterials[(activeIndex + 1) % length],
                position: 'right',
            },
        ]
    }, [allMaterials, activeIndex])

    useEffect(() => {
        if (spaceQuery.isError) {
            toast.error(
                spaceQuery.error instanceof Error
                    ? spaceQuery.error.message
                    : 'Не удалось загрузить пространство',
            )
        }
    }, [spaceQuery.isError, spaceQuery.error])

    useEffect(() => {
        if (materialsQuery.isError) {
            toast.error(
                materialsQuery.error instanceof Error
                    ? materialsQuery.error.message
                    : 'Не удалось загрузить материалы',
            )
        }
    }, [materialsQuery.isError, materialsQuery.error])

    useEffect(() => {
        if (
            testsQuery.isError &&
            !(
                testsQuery.error instanceof ApiError &&
                testsQuery.error.status === 404
            )
        ) {
            toast.error(
                testsQuery.error instanceof Error
                    ? testsQuery.error.message
                    : 'Не удалось загрузить тесты',
            )
        }
    }, [testsQuery.isError, testsQuery.error])

    const refreshMaterials = async () => {
        await queryClient.invalidateQueries({
            queryKey: ['space-materials', id],
        })

        await queryClient.invalidateQueries({
            queryKey: ['workspace'],
        })

        notifyDataChanged()
    }

    const removeMutation = useMutation({
        mutationFn: (materialId: string) =>
            removeMaterialFromSpace(id!, materialId),

        onMutate: async (materialId) => {
            const queryKey = ['space-materials', id]

            await queryClient.cancelQueries({ queryKey })

            const previousMaterials =
                queryClient.getQueryData<MaterialDto[]>(queryKey)

            const index =
                previousMaterials?.findIndex(
                    (material) => material.id === materialId,
                ) ?? -1

            const nextMaterial =
                index >= 0 && previousMaterials
                    ? previousMaterials[index + 1] ??
                    previousMaterials[index - 1] ??
                    null
                    : null

            if (activeMaterialId === materialId) {
                setActiveMaterialId(nextMaterial?.id ?? null)
            }

            queryClient.setQueryData<MaterialDto[]>(
                queryKey,
                (old) =>
                    old?.filter((material) => material.id !== materialId) ?? [],
            )

            return { previousMaterials }
        },

        onSuccess: async () => {
            setOpenMenuId(null)

            await refreshMaterials()

            toast.success('Материал убран из пространства')
        },

        onError: (error: Error, _materialId, context) => {
            if (context?.previousMaterials) {
                queryClient.setQueryData(
                    ['space-materials', id],
                    context.previousMaterials,
                )
            }

            toast.error(error.message || 'Не удалось убрать материал')
        },

        onSettled: () => {
            void queryClient.invalidateQueries({
                queryKey: ['space-materials', id],
            })
        },
    })

    const updateMutation = useMutation({
        mutationFn: (data: SpaceUpdateDto) =>
            updateSpace(id!, data),

        onSuccess: async () => {
            await queryClient.invalidateQueries({
                queryKey: ['space', id],
            })

            await queryClient.invalidateQueries({
                queryKey: ['workspace'],
            })

            notifyDataChanged()

            toast.success('Настройки пространства обновлены')
        },

        onError: (error: Error) => {
            toast.error(error.message || 'Не удалось изменить пространство')
        },
    })

    const deleteMutation = useMutation({
        mutationFn: () => deleteSpace(id!),

        onSuccess: () => {
            notifyDataChanged()
            toast.success('Пространство удалено')
            navigate('/spaces')
        },

        onError: (error: Error) => {
            toast.error(error.message || 'Не удалось удалить пространство')
        },
    })

    const summaryMutation = useMutation({
        mutationFn: () =>
            api<SummaryDto>(
                `/spaces/${encodeURIComponent(id!)}/summary`,
                { method: 'POST' },
            ),

        onSuccess: (result) => {
            setSummary(result.summary)
            setSummaryReady(true)
            toast.success('Выжимка сформирована')
        },

        onError: (error: Error) => {
            toast.error(error.message || 'Не удалось сформировать выжимку')
        },
    })

    const testMutation = useMutation({
        mutationFn: () =>
            api<SpaceTestDto>(
                `/spaces/${encodeURIComponent(id!)}/tests/generate`,
                { method: 'POST' },
            ),

        onSuccess: async () => {
            await queryClient.invalidateQueries({
                queryKey: ['space-tests', id],
            })

            toast.success('Тест сгенерирован')
        },

        onError: (error: Error) => {
            toast.error(error.message || 'Не удалось сгенерировать тест')
        },
    })

    function handleRename() {
        if (!space) return

        const title = window.prompt(
            'Название пространства',
            space.title,
        )

        if (title?.trim() && title.trim() !== space.title) {
            updateMutation.mutate({
                title: title.trim(),
            })
        }
    }

    async function handleDownloadSummary() {
        if (!summaryReady || !id) return

        try {
            const blob = await apiBlob(
                `/spaces/${encodeURIComponent(id)}/summary/pdf`,
            )

            const url = URL.createObjectURL(blob)
            const anchor = document.createElement('a')

            anchor.href = url
            anchor.download = `${space?.title ?? 'summary'}.pdf`
            anchor.click()

            window.setTimeout(() => {
                URL.revokeObjectURL(url)
            }, 1000)
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : 'Не удалось скачать PDF',
            )
        }
    }

    function moveActive(direction: -1 | 1) {
        if (allMaterials.length < 2) return

        const next =
            (activeIndex + direction + allMaterials.length) %
            allMaterials.length

        setSlideDirection(direction > 0 ? 'next' : 'previous')
        setSlideKey((current) => current + 1)
        setActiveMaterialId(allMaterials[next].id)
        setOpenMenuId(null)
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

                    <div className={styles.content}>
                        <SpaceSkeleton />
                    </div>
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
                        <h1>Не удалось открыть пространство</h1>

                        <p>
                            {spaceQuery.error instanceof Error
                                ? spaceQuery.error.message
                                : 'Пространство не найдено.'}
                        </p>

                        <div className={styles.errorActions}>
                            <button
                                className={styles.secondaryButton}
                                onClick={() => void spaceQuery.refetch()}
                            >
                                Повторить
                            </button>

                            <button
                                className={styles.primaryButton}
                                onClick={() => navigate('/spaces')}
                            >
                                ← Пространства
                            </button>
                        </div>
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

                            <span className={styles.subjectIcon}>
                                <SpaceIcon size={20} strokeWidth={2} />
                            </span>

                            <h1>{space.title}</h1>
                        </div>

                        <div className={styles.settings}>
                            <button
                                type="button"
                                className={styles.iconButton}
                                title={
                                    space.is_public
                                        ? 'Сделать приватным'
                                        : 'Сделать публичным'
                                }
                                aria-label={
                                    space.is_public
                                        ? 'Сделать приватным'
                                        : 'Сделать публичным'
                                }
                                onClick={() =>
                                    updateMutation.mutate({
                                        is_public: !space.is_public,
                                    })
                                }
                                disabled={updateMutation.isPending}
                            >
                                {space.is_public
                                    ? <Globe size={19} />
                                    : <Lock size={19} />}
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
                                onClick={() => {
                                    if (
                                        window.confirm(
                                            'Удалить пространство? Файлы в каталоге не будут удалены.',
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
                                onClick={() => navigate('/catalog')}
                            >
                                В каталог
                            </button>
                        </div>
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
                                    allMaterials.length > 0
                                        ? styles.hasMaterials
                                        : ''
                                }`}
                            >
                                {allMaterials.length === 0 ? (
                                    <div className={styles.noMaterials}>
                                        В пространстве пока нет материалов.
                                        Перейдите в каталог, чтобы добавить файл.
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
                                        {visibleMaterials.map(
                                            ({ material, position }) => {
                                                const format = materialFormat(
                                                    material.file_type,
                                                )

                                                const isDocx =
                                                    format.toLowerCase() === 'docx'

                                                return (
                                                    <article
                                                        key={position}
                                                        className={`
                                                            ${styles.materialCard}
                                                            ${styles[position]}
                                                            ${
                                                                position === 'center'
                                                                    ? styles.activeCard
                                                                    : ''
                                                            }
                                                        `}
                                                        onClick={() => {
                                                            if (position !== 'center') {
                                                                setActiveMaterialId(material.id)
                                                                setOpenMenuId(null)
                                                            }
                                                        }}
                                                    >
                                                        <span
                                                            className={styles.fileFormat}
                                                            data-format={format.toLowerCase()}
                                                            style={
                                                                isDocx
                                                                    ? { color: 'rgb(101 185 232 / 22%)' }
                                                                    : undefined
                                                            }
                                                            aria-hidden="true"
                                                        >
                                                            {format}
                                                        </span>

                                                        <div
                                                            className={styles.cardContent}
                                                            key={material.id}
                                                        >
                                                            <div className={styles.cardHeader}>
                                                                <div className={styles.cardTitleBlock}>
                                                                    <h3>{material.title}</h3>
                                                                </div>

                                                                <div className={styles.menuWrapper}>
                                                                    <button
                                                                        type="button"
                                                                        className={styles.moreButton}
                                                                        aria-label={`Меню материала ${material.title}`}
                                                                        aria-expanded={
                                                                            openMenuId === material.id
                                                                        }
                                                                        onClick={(event) => {
                                                                            event.stopPropagation()

                                                                            setOpenMenuId((current) =>
                                                                                current === material.id
                                                                                    ? null
                                                                                    : material.id,
                                                                            )
                                                                        }}
                                                                    >
                                                                        <MoreVertical size={19} />
                                                                    </button>

                                                                    {openMenuId === material.id && (
                                                                        <div className={styles.contextMenu}>
                                                                            <button
                                                                                type="button"
                                                                                className={styles.removeButton}
                                                                                disabled={removeMutation.isPending}
                                                                                onClick={(event) => {
                                                                                    event.stopPropagation()

                                                                                    const confirmed =
                                                                                        window.confirm(
                                                                                            'Убрать материал из пространства? Сам файл останется в каталоге.',
                                                                                        )

                                                                                    setOpenMenuId(null)

                                                                                    if (confirmed) {
                                                                                        removeMutation.mutate(
                                                                                            material.id,
                                                                                        )
                                                                                    }
                                                                                }}
                                                                            >
                                                                                <Trash2 size={16} />
                                                                                Убрать
                                                                            </button>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </div>

                                                            <span className={styles.cardAuthor}>
                                                                {material.authors || 'Автор не указан'}
                                                            </span>
                                                        </div>
                                                    </article>
                                                )
                                            },
                                        )}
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

                            <div className={styles.sectionActions}>
                                <button
                                    className={styles.generateButton}
                                    onClick={() => summaryMutation.mutate()}
                                    disabled={
                                        summaryMutation.isPending ||
                                        allMaterials.length === 0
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
                        </div>

                        <div className={styles.summaryBox}>
                            {summaryMutation.isPending ? (
                                <div className={styles.summaryLoading}>
                                    <span>Генерация выжимки...</span>
                                </div>
                            ) : summaryReady ? (
                                <div className={styles.summaryText}>
                                    {summary}
                                </div>
                            ) : (
                                <div className={styles.summaryPlaceholder}>
                                    <p>
                                        Здесь появится ИИ-выжимка по материалам пространства.
                                    </p>
                                </div>
                            )}
                        </div>
                    </section>

                    {/* Тестирование */}

                    <section className={styles.section}>
                        <div className={styles.sectionHeader}>
                            <h2>Тестирование</h2>

                            <button
                                className={styles.addTestButton}
                                onClick={() => testMutation.mutate()}
                                disabled={
                                    testMutation.isPending ||
                                    allMaterials.length === 0
                                }
                            >
                                {testMutation.isPending
                                    ? 'Генерация...'
                                    : '+ Сгенерировать тест'}
                            </button>
                        </div>

                        <div className={styles.testsList}>
                            {testsQuery.isLoading ? (
                                <>
                                    <div className={styles.skeletonTest} />
                                    <div className={styles.skeletonTest} />
                                </>
                            ) : tests.length === 0 ? (
                                <div className={styles.emptyTests}>
                                    Тесты пока не созданы. Сгенерируйте первый тест
                                    по материалам пространства.
                                </div>
                            ) : (
                                tests.map((test) => (
                                    <div
                                        className={styles.testRow}
                                        key={test.id}
                                    >
                                        <div className={styles.testTitle}>
                                            <FileText size={17} />
                                            <strong>{test.title}</strong>
                                            <span>
                                                ({test.questions_count} вопросов)
                                            </span>
                                        </div>

                                        <div className={styles.testInfo}>
                                            Сложность: {test.difficulty}
                                            {' · '}
                                            {test.duration_minutes} мин
                                        </div>

                                        <button
                                            className={styles.passButton}
                                            onClick={() =>
                                                navigate(
                                                    `/tests/${encodeURIComponent(test.id)}`,
                                                )
                                            }
                                        >
                                            Пройти тест
                                        </button>
                                    </div>
                                ))
                            )}
                        </div>
                    </section>
                </div>
            </main>
        </div>
    )
}
