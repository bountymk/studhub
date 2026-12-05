import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Download, FileText, X } from 'lucide-react'
import {
  downloadMaterial,
  getDocumentPreview,
  getDocumentStructure,
  getMaterialFile,
  materialFormat,
  type MaterialDto,
} from '@/shared/api/materials'
import type { SpaceDto } from '@/shared/api/spaces'
import { Modal } from './Modal'
import { showError } from './errorNoticeEvents'
import styles from './Preview.module.scss'

export function MaterialPreview({
  material,
  onClose,
  spaces = [],
  onAdd,
}: {
  material: MaterialDto
  onClose: () => void
  spaces?: SpaceDto[]
  onAdd?: (space: SpaceDto) => Promise<void>
}) {
  const [preview, setPreview] = useState<{
    materialId: string
    url?: string
    text?: string
    error?: string
  }>()
  const [showSpaces, setShowSpaces] = useState(false)
  const [adding, setAdding] = useState(false)
  const [navigation, setNavigation] = useState<{
    materialId: string
    page: number
    section?: number
  }>()
  const sectionTarget = useRef<HTMLSpanElement>(null)
  const format = materialFormat(material.file_type)
  const structureQuery = useQuery({
    queryKey: ['material-structure', material.id],
    queryFn: ({ signal }) => getDocumentStructure(material.id, signal),
    enabled: format !== '—',
    retry: false,
    gcTime: 0,
    refetchInterval: ({ state }) =>
      state.data?.status === 'pending' && state.dataUpdateCount < 10
        ? 750
        : false,
  })
  const structure = structureQuery.data?.structure
  const navigationHere =
    navigation?.materialId === material.id ? navigation : undefined
  const page = navigationHere?.page ?? 1
  const sectionIndex = navigationHere?.section
  const section =
    sectionIndex === undefined ? undefined : structure?.sections[sectionIndex]
  const current = preview?.materialId === material.id ? preview : undefined
  const loadFile =
    format === 'PDF' ||
    (format !== '—' &&
      !structure &&
      (structureQuery.data !== undefined || structureQuery.isError))

  useEffect(() => {
    sectionTarget.current?.scrollIntoView({ block: 'start' })
  }, [material.id, page, sectionIndex])

  useEffect(() => {
    if (!loadFile) return
    const controller = new AbortController()
    const { signal } = controller
    let url: string | undefined
    async function load() {
      try {
        if (material.file_type === 'docx') {
          const result = await getDocumentPreview(material.id, signal)
          if (!signal.aborted)
            setPreview({ materialId: material.id, text: result.text })
          return
        }
        const blob = await getMaterialFile(material.id, signal)
        if (signal.aborted) return
        if (material.file_type === 'pdf' && blob.type === 'application/pdf') {
          url = URL.createObjectURL(blob)
          setPreview({ materialId: material.id, url })
        } else if (material.file_type === 'txt') {
          const text = await blob.slice(0, 100_000).text()
          if (!signal.aborted) setPreview({ materialId: material.id, text })
        } else {
          setPreview({
            materialId: material.id,
            error: 'Предпросмотр этого формата недоступен.',
          })
        }
      } catch (error) {
        if (!signal.aborted) {
          const message =
            error instanceof Error
              ? error.message
              : 'Не удалось открыть материал'
          setPreview({ materialId: material.id, error: message })
          showError(message, 'Предпросмотр недоступен')
        }
      }
    }
    void load()
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [loadFile, material.id, material.file_type])

  const pageText = structure?.pages?.[page - 1]
  const lines = section?.line != null ? pageText?.split('\n') : undefined

  return (
    <Modal
      isOpen
      title={`Предпросмотр материала: ${material.title}`}
      onClose={onClose}
      className={`${styles.dialog} ${styles.materialDialog}`}
    >
      <div className={styles.toolbar}>
        <span className={styles.format}>
          <FileText size={16} /> {format}
        </span>
        <div className={styles.metadata}>
          <strong>{material.title}</strong>
          {material.authors && <span>{material.authors}</span>}
        </div>
        <button
          type="button"
          onClick={() =>
            void downloadMaterial(material).catch((error: Error) =>
              showError(error.message, 'Не удалось скачать материал')
            )
          }
        >
          <Download size={16} /> Скачать
        </button>
        {onAdd && spaces.length > 0 && (
          <button
            type="button"
            onClick={() => setShowSpaces(!showSpaces)}
            aria-expanded={showSpaces}
          >
            Добавить в пространство
          </button>
        )}
        <button
          type="button"
          aria-label="Закрыть предпросмотр материала"
          onClick={onClose}
        >
          <X size={18} />
        </button>
      </div>
      {showSpaces && (
        <div className={styles.destinations}>
          {spaces.map((space) => (
            <button
              key={space.id}
              type="button"
              disabled={adding}
              onClick={async () => {
                setAdding(true)
                try {
                  await onAdd?.(space)
                  setShowSpaces(false)
                } catch (error) {
                  showError(
                    error instanceof Error
                      ? error.message
                      : 'Не удалось добавить материал'
                  )
                } finally {
                  setAdding(false)
                }
              }}
            >
              {space.title}
            </button>
          ))}
        </div>
      )}
      {structure &&
        (structure.page_count > 1 || structure.sections.length > 0) && (
          <div className={styles.documentNavigation}>
            {structure.page_count > 1 && (
              <label>
                Страница
                <select
                  value={page}
                  onChange={(event) =>
                    setNavigation({
                      materialId: material.id,
                      page: Number(event.target.value),
                    })
                  }
                >
                  {Array.from({ length: structure.page_count }, (_, index) => (
                    <option key={index + 1} value={index + 1}>
                      {index + 1}
                    </option>
                  ))}
                </select>
                из {structure.page_count}
              </label>
            )}
            {structure.sections.length > 0 && (
              <label>
                Раздел
                <select
                  value={sectionIndex ?? ''}
                  onChange={(event) => {
                    if (event.target.value === '') {
                      setNavigation({ materialId: material.id, page })
                      return
                    }
                    const index = Number(event.target.value)
                    setNavigation({
                      materialId: material.id,
                      page: structure.sections[index].page,
                      section: index,
                    })
                  }}
                >
                  <option value="">Выбрать раздел</option>
                  {structure.sections.map((entry, index) => (
                    <option key={index} value={index}>
                      {'  '.repeat(entry.level - 1)}
                      {entry.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        )}
      <div className={styles.document}>
        {current?.url ? (
          <iframe
            key={page}
            src={`${current.url}#page=${page}`}
            title={material.title}
          />
        ) : pageText !== undefined ? (
          <pre key={page}>
            {lines && section?.line != null ? (
              <>
                {lines
                  .slice(0, section.line)
                  .map((line) => `${line}\n`)
                  .join('')}
                <span ref={sectionTarget}>{lines[section.line]}</span>
                {lines
                  .slice(section.line + 1)
                  .map((line) => `\n${line}`)
                  .join('')}
              </>
            ) : (
              pageText || 'Документ не содержит текста.'
            )}
          </pre>
        ) : current?.text !== undefined ? (
          <pre>{current.text || 'Документ не содержит текста.'}</pre>
        ) : (
          <p role="status">
            {current?.error ??
              (format === '—'
                ? 'Предпросмотр этого формата недоступен.'
                : 'Загрузка материала…')}
          </p>
        )}
      </div>
    </Modal>
  )
}
