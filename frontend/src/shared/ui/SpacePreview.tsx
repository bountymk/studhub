import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, X } from 'lucide-react'
import { toast } from './toasts'
import { ApiError } from '@/shared/api/http'
import {
  materialFormat,
  notifyDataChanged,
  type MaterialDto,
} from '@/shared/api/materials'
import {
  getPublicSpacePreview,
  getSpacePreview,
  subscribe,
  type PublicSpacePreviewDto,
  type SpaceDetailsDto,
  type SpaceDto,
} from '@/shared/api/spaces'
import { saveSummaryCopy } from '@/shared/api/summaries'
import { copyTest } from '@/shared/api/tests'
import { subjectLook } from '@/shared/subjects'
import { CopySpaceButton } from './CopySpaceButton'
import { MaterialPreview } from './MaterialPreview'
import { Modal } from './Modal'
import styles from './Preview.module.scss'
import { showError, useErrorToast } from './errorNoticeEvents'

const filesPerSlide = 3

type Summary = { id: string; title: string; content: string }
type CopyItem = { kind: 'test'; id: string } | ({ kind: 'summary' } & Summary)

const copyLabels = {
  test: {
    done: 'Тест скопирован в ваше пространство',
    duplicate: 'Тест уже есть в этом пространстве',
    error: 'Не удалось скопировать тест',
  },
  summary: {
    done: 'Выжимка скопирована в ваше пространство',
    duplicate: 'Выжимка уже есть в этом пространстве',
    error: 'Не удалось скопировать выжимку',
  },
}

const summaryLabels: Record<
  Exclude<PublicSpacePreviewDto['summary_status'], 'ready'>,
  string
> = {
  not_generated: 'Общая выжимка ещё не создана',
  outdated: 'Общая выжимка устарела',
}

export function SpacePreview({
  space,
  subject,
  onClose,
  onBack = onClose,
  canSubscribe = false,
  onSubscribed,
}: {
  space: SpaceDto
  subject?: string
  onClose: () => void
  onBack?: () => void
  canSubscribe?: boolean
  onSubscribed?: () => void
}) {
  const [material, setMaterial] = useState<MaterialDto | null>(null)
  const [fileStart, setFileStart] = useState(0)
  const [copyId, setCopyId] = useState<string | null>(null)
  const backButton = useRef<HTMLButtonElement>(null)
  const queryClient = useQueryClient()

  useEffect(() => {
    const opener = document.activeElement
    backButton.current?.focus({ preventScroll: true })
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true })
      }
    }
  }, [])

  const subscription = useMutation({
    mutationFn: async () => {
      try {
        await subscribe(space.id)
        return true
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 409) throw error
        return false
      }
    },
    onSuccess: (added) => {
      notifyDataChanged()
      if (added)
        toast.success('Пространство добавлено', { description: space.title })
      else
        toast.warning('Пространство уже добавлено', {
          description: space.title,
        })
    },
    onError: (error) =>
      showError(error.message, 'Не удалось добавить пространство'),
  })
  const copy = useMutation({
    mutationFn: async ({
      item,
      destination,
    }: {
      item: CopyItem
      destination: SpaceDto
    }) => {
      if (item.kind === 'test') await copyTest(item.id, destination.id)
      else await saveSummaryCopy(destination.id, space.title, item)
    },
    onSuccess: (_, { item, destination }) => {
      void queryClient.invalidateQueries({
        queryKey: ['space', destination.id],
      })
      void queryClient.invalidateQueries({
        queryKey: ['space-preview', destination.id],
      })
      notifyDataChanged()
      setCopyId((current) =>
        current === `${item.kind}:${item.id}` ? null : current
      )
      toast.success(copyLabels[item.kind].done, {
        description:
          item.kind === 'summary'
            ? `«${destination.title}» · файл TXT`
            : destination.title,
      })
    },
    onError: (error, { item, destination }) => {
      if (error instanceof ApiError && error.status === 409) {
        toast.warning(copyLabels[item.kind].duplicate, {
          description: destination.title,
        })
      } else {
        showError(error.message, copyLabels[item.kind].error)
      }
    },
  })

  function copyButton(item: CopyItem, label: string) {
    const id = `${item.kind}:${item.id}`
    const activeCopy = copy.isPending ? copy.variables : undefined
    const copyingThis =
      activeCopy?.item.id === item.id && activeCopy.item.kind === item.kind
    return (
      <CopySpaceButton
        label={label}
        sourceId={space.id}
        open={copyId === id}
        onOpenChange={(open) => setCopyId(open ? id : null)}
        disabled={Boolean(activeCopy && !copyingThis)}
        copyingTo={copyingThis ? activeCopy.destination.id : undefined}
        onSelect={(destination) => copy.mutate({ item, destination })}
      />
    )
  }
  const preview = useInfiniteQuery({
    queryKey: ['space-preview', space.id, space.is_public],
    queryFn: ({
      signal,
      pageParam,
    }): Promise<SpaceDetailsDto | PublicSpacePreviewDto> =>
      space.is_public
        ? getPublicSpacePreview(space.id, signal, pageParam)
        : getSpacePreview(space.id, signal, pageParam),
    initialPageParam: 0,
    getNextPageParam: ({ materials: { offset, limit, total } }) =>
      offset + limit < total ? offset + limit : undefined,
    gcTime: 0,
    retry: false,
  })
  useErrorToast(preview.error, 'Не удалось загрузить предпросмотр пространства')
  const details = preview.data?.pages[0]
  const summaryStatus =
    details && 'summary_status' in details ? details.summary_status : undefined
  const files =
    preview.data?.pages.flatMap((page) => page.materials.items) ?? []
  const total = details?.materials.total ?? 0
  const lastFileStart = Math.max(
    0,
    Math.floor((files.length - 1) / filesPerSlide) * filesPerSlide
  )
  const visibleStart = Math.min(fileStart, lastFileStart)
  const nextStart = visibleStart + filesPerSlide
  const canGoBack = visibleStart > 0 && !preview.isFetchingNextPage
  const canGoForward = nextStart < total && !preview.isFetching
  const summary = details?.space_summary
  const titles = new Map(files.map((file) => [file.id, file.title]))
  const summaries: Summary[] = [
    ...(summary?.summary.content
      ? [
          {
            id: summary.id,
            title: 'Общая выжимка пространства',
            content: summary.summary.content,
          },
        ]
      : []),
    ...(details?.summaries ?? []).map((item) => ({
      id: item.id,
      title: titles.get(item.material_id) ?? 'Выжимка материала',
      content: item.content,
    })),
  ]
  const { icon: SubjectIcon, theme: subjectTheme } = subjectLook(subject)

  async function nextFiles() {
    if (!canGoForward) return
    if (nextStart + filesPerSlide > files.length && preview.hasNextPage) {
      const result = await preview.fetchNextPage()
      if (result.isFetchNextPageError) return
      if (
        !result.data?.pages.some(
          (page) =>
            page.materials.offset + page.materials.items.length > nextStart
        )
      )
        return
    }
    setFileStart(nextStart)
  }

  function containTabFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return
    const controls = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        'button:not(:disabled), a[href], summary'
      )
    ).filter((element) => element.getClientRects().length > 0)
    const first = controls[0]
    const last = controls.at(-1)
    if (event.shiftKey && event.target === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && event.target === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return (
    <>
      <Modal
        isOpen
        title={`Предпросмотр: ${details?.title ?? space.title}`}
        onClose={onClose}
        className={styles.spaceDialog}
      >
        <div className={styles.spaceContent} onKeyDown={containTabFocus}>
          <header className={styles.spaceHeader}>
            <button type="button" ref={backButton} onClick={onBack}>
              <ArrowLeft size={15} /> Назад
            </button>
            <h2>Предпросмотр: {details?.title ?? space.title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть предпросмотр пространства"
            >
              <X size={19} />
            </button>
          </header>
          <div className={styles.spaceIdentity}>
            <span className={styles.spaceAvatar} data-subject={subjectTheme}>
              <SubjectIcon size={21} aria-hidden="true" />
            </span>
            <div className={styles.identityMetadata}>
              <strong>{details?.title ?? space.title}</strong>
              <div className={styles.identityDetails}>
                <span>Автор не указан</span>
                {subject && (
                  <span
                    className={styles.subjectPill}
                    data-subject={subjectTheme}
                  >
                    {subject}
                  </span>
                )}
              </div>
            </div>
            {canSubscribe && (
              <button
                type="button"
                className={styles.subscribe}
                disabled={
                  !details || subscription.isPending || subscription.isSuccess
                }
                onClick={() =>
                  subscription.mutate(undefined, { onSuccess: onSubscribed })
                }
              >
                {subscription.isSuccess
                  ? 'Пространство добавлено'
                  : 'Добавить к себе в пространство'}
              </button>
            )}
          </div>
          {preview.isPending && <p role="status">Загрузка предпросмотра…</p>}
          {preview.isLoadingError && (
            <div className={styles.previewError}>
              <p>{preview.error.message}</p>
              <button type="button" onClick={() => void preview.refetch()}>
                Повторить загрузку
              </button>
            </div>
          )}
          {details && (
            <section>
              <h3>Прикреплённые файлы ({total})</h3>
              {files.length ? (
                <div className={styles.fileCarousel}>
                  <button
                    type="button"
                    aria-label="Предыдущие файлы"
                    aria-disabled={!canGoBack}
                    onClick={() => {
                      if (canGoBack) setFileStart(visibleStart - filesPerSlide)
                    }}
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <ul
                    className={styles.files}
                    aria-busy={preview.isFetchingNextPage}
                  >
                    {files.slice(visibleStart, nextStart).map((item) => (
                      <li key={item.id}>
                        <button type="button" onClick={() => setMaterial(item)}>
                          <span
                            className={styles.format}
                            data-format={item.file_type?.toLowerCase()}
                          >
                            {materialFormat(item.file_type)}
                          </span>
                          <strong>{item.title}</strong>
                          <span className={styles.fileAction}>
                            <FileText size={13} aria-hidden="true" /> Просмотр
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    aria-label="Следующие файлы"
                    aria-disabled={!canGoForward}
                    onClick={() => void nextFiles()}
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>
              ) : (
                <p>Прикреплённых файлов пока нет.</p>
              )}
              {preview.isFetchNextPageError && (
                <p role="alert">
                  Не удалось загрузить следующие файлы. Нажмите стрелку ещё раз.
                </p>
              )}
            </section>
          )}
          {((summaryStatus && summaryStatus !== 'ready') ||
            summaries.length > 0) && (
            <section>
              <div className={styles.sectionHeader}>
                <h3>ИИ-Выжимки ({summaries.length})</h3>
                {summaryStatus && summaryStatus !== 'ready' && (
                  <p className={styles.sectionStatus}>
                    {summaryLabels[summaryStatus]}
                  </p>
                )}
              </div>
              <ul className={styles.summaryGrid}>
                {summaries.map((item) => (
                  <li key={item.id}>
                    <details>
                      <summary>{item.title}</summary>
                      <p className={styles.summary}>{item.content}</p>
                    </details>
                    {space.is_public &&
                      copyButton(
                        { ...item, kind: 'summary' },
                        'Скопировать себе'
                      )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {details && (space.is_public || details.tests.length > 0) && (
            <section>
              <div className={styles.sectionHeader}>
                <h3>Тесты для тренировки ({details.tests.length})</h3>
                {details.tests.length === 0 && (
                  <p className={styles.sectionStatus}>
                    Готовых тестов пока нет
                  </p>
                )}
              </div>
              <ul className={styles.testList}>
                {details.tests.map((test) => (
                  <li key={test.id}>
                    <Link
                      className={styles.link}
                      to={`/tests/${encodeURIComponent(test.id)}`}
                    >
                      {test.title}
                      {test.questions_count
                        ? ` (${test.questions_count} вопр.)`
                        : ''}
                    </Link>
                    {space.is_public &&
                      copyButton(
                        { kind: 'test', id: test.id },
                        'Скопировать тест'
                      )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className={styles.spaceFooter}>
            <button type="button" onClick={onClose}>
              Закрыть
            </button>
          </div>
        </div>
      </Modal>
      {material && (
        <MaterialPreview
          material={material}
          onClose={() => setMaterial(null)}
        />
      )}
    </>
  )
}
