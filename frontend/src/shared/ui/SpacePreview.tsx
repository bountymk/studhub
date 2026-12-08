import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight, FileText, X } from 'lucide-react'
import { toast } from './toasts'
import {
  getMaterials,
  materialFormat,
  notifyDataChanged,
  type MaterialDto,
} from '@/shared/api/materials'
import {
  getMySpaces,
  getPublicSpacePreview,
  getSpacePreview,
  type SpaceDto,
} from '@/shared/api/spaces'
import { copyTest } from '@/shared/api/tests'
import { subjectLook } from '@/shared/subjects'
import { MaterialPreview } from './MaterialPreview'
import { Modal } from './Modal'
import styles from './Preview.module.scss'
import { showError } from './errorNoticeEvents'

export function SpacePreview({
  space,
  subject,
  onClose,
  onAdd,
}: {
  space: SpaceDto
  subject?: string
  onClose: () => void
  onAdd?: () => Promise<void>
}) {
  const [material, setMaterial] = useState<MaterialDto | null>(null)
  const [adding, setAdding] = useState(false)
  const [copyId, setCopyId] = useState<string | null>(null)
  const fileStrip = useRef<HTMLUListElement>(null)
  const queryClient = useQueryClient()
  const destinations = useQuery({
    queryKey: ['my-spaces'],
    queryFn: ({ signal }) => getMySpaces(signal),
    enabled: Boolean(copyId),
  })
  const copy = useMutation({
    mutationFn: ({
      testId,
      destination,
    }: {
      testId: string
      destination: string
    }) => copyTest(testId, destination),
    onSuccess: (_, { destination }) => {
      void queryClient.invalidateQueries({ queryKey: ['space', destination] })
      void queryClient.invalidateQueries({
        queryKey: ['space-preview', destination],
      })
      notifyDataChanged()
      setCopyId(null)
      toast.success('Тест скопирован')
    },
    onError: (error) => showError(error.message, 'Не удалось скопировать тест'),
  })
  const details = useQuery({
    queryKey: ['space-preview', space.id],
    queryFn: ({ signal }) =>
      space.is_public
        ? getPublicSpacePreview(space.id, signal)
        : getSpacePreview(space.id, signal),
  })
  const files = useQuery({
    queryKey: ['space-materials', space.id],
    queryFn: ({ signal }) => getMaterials(space.id, signal),
  })
  const summary = details.data?.space_summary?.summary.content
  const titles = new Map(files.data?.map((file) => [file.id, file.title]))
  const summaries = [
    ...(summary
      ? [{ id: 'space', title: 'Общая выжимка пространства', content: summary }]
      : []),
    ...(details.data?.summaries ?? []).map((item) => ({
      id: item.id,
      title: titles.get(item.material_id) ?? 'Выжимка материала',
      content: item.content,
    })),
  ]
  const SubjectIcon = subjectLook(subject).icon

  function scrollFiles(direction: number) {
    const strip = fileStrip.current
    if (strip)
      strip.scrollBy({
        left: direction * strip.clientWidth,
        behavior: 'smooth',
      })
  }

  return (
    <>
      <Modal
        isOpen
        title={`Предпросмотр: ${space.title}`}
        onClose={onClose}
        className={`${styles.dialog} ${styles.spaceDialog}`}
        overlayClassName={
          onAdd
            ? `${styles.spaceOverlay} ${styles.addSpaceOverlay}`
            : styles.spaceOverlay
        }
      >
        <div className={styles.spaceContent}>
          <header className={styles.spaceHeader}>
            <button type="button" onClick={onClose}>
              <ArrowLeft size={15} /> Назад
            </button>
            <h2>Предпросмотр: {space.title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть предпросмотр пространства"
            >
              <X size={19} />
            </button>
          </header>
          <div className={styles.spaceIdentity}>
            <span className={styles.spaceAvatar}>
              <SubjectIcon size={21} aria-hidden="true" />
            </span>
            <div className={styles.identityMetadata}>
              <strong>{space.title}</strong>
              <div className={styles.identityDetails}>
                <span>Автор не указан</span>
                {subject && (
                  <span className={styles.subjectPill}>{subject}</span>
                )}
              </div>
            </div>
            {onAdd && (
              <button
                type="button"
                className={styles.subscribe}
                disabled={adding}
                onClick={async () => {
                  setAdding(true)
                  try {
                    await onAdd()
                  } finally {
                    setAdding(false)
                  }
                }}
              >
                Добавить к себе в пространство
              </button>
            )}
          </div>
          {(details.isError || files.isError) && (
            <p role="status">
              {details.error?.message ?? files.error?.message}
            </p>
          )}
          <section>
            <h3>
              Прикреплённые файлы{files.data ? ` (${files.data.length})` : ''}
            </h3>
            {files.isPending ? (
              <p>Загрузка…</p>
            ) : files.data?.length ? (
              <div className={styles.fileCarousel}>
                <button
                  type="button"
                  aria-label="Предыдущие файлы"
                  onClick={() => scrollFiles(-1)}
                >
                  <ChevronLeft size={18} />
                </button>
                <ul ref={fileStrip} className={styles.files}>
                  {files.data.map((item) => (
                    <li key={item.id}>
                      <button type="button" onClick={() => setMaterial(item)}>
                        <span
                          className={styles.format}
                          data-format={item.file_type}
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
                  onClick={() => scrollFiles(1)}
                >
                  <ChevronRight size={18} />
                </button>
              </div>
            ) : (
              !files.isError && <p>Прикреплённых файлов пока нет.</p>
            )}
          </section>
          {summaries.length > 0 && (
            <section>
              <h3>ИИ-Выжимки ({summaries.length})</h3>
              <ul className={styles.summaryGrid}>
                {summaries.map((item) => (
                  <li key={item.id}>
                    <details>
                      <summary>{item.title}</summary>
                      <p className={styles.summary}>{item.content}</p>
                    </details>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(item.content)
                          toast.success('Выжимка скопирована')
                        } catch {
                          showError('Не удалось скопировать выжимку')
                        }
                      }}
                    >
                      Скопировать себе
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!!details.data?.tests.length && (
            <section>
              <h3>Тесты для тренировки ({details.data.tests.length})</h3>
              <ul className={styles.testList}>
                {details.data.tests.map((test) => (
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
                    {space.is_public && (
                      <button
                        type="button"
                        aria-expanded={copyId === test.id}
                        onClick={() =>
                          setCopyId(copyId === test.id ? null : test.id)
                        }
                      >
                        Скопировать тест
                      </button>
                    )}
                    {copyId === test.id && (
                      <div className={styles.copyDestinations}>
                        {destinations.isPending ? (
                          <p>Загрузка…</p>
                        ) : destinations.isError ? (
                          <p>{destinations.error.message}</p>
                        ) : (
                          destinations.data
                            .filter((item) => item.id !== space.id)
                            .map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                disabled={copy.isPending}
                                onClick={() =>
                                  copy.mutate({
                                    testId: test.id,
                                    destination: item.id,
                                  })
                                }
                              >
                                {item.title}
                              </button>
                            ))
                        )}
                        {destinations.data &&
                          !destinations.data.some(
                            (item) => item.id !== space.id
                          ) && (
                            <p>Нет доступных пространств для копирования.</p>
                          )}
                      </div>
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
