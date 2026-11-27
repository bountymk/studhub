import { useEffect, useState } from 'react'
import { Download, FileText, X } from 'lucide-react'
import {
  downloadMaterial,
  getDocumentPreview,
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
    url?: string
    text?: string
    error?: string
  }>()
  const [showSpaces, setShowSpaces] = useState(false)
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let url: string | undefined
    async function load() {
      try {
        if (material.file_type === 'docx') {
          const result = await getDocumentPreview(material.id, signal)
          if (!signal.aborted) setPreview({ text: result.text })
          return
        }
        const blob = await getMaterialFile(material.id, signal)
        if (signal.aborted) return
        if (material.file_type === 'pdf' && blob.type === 'application/pdf') {
          url = URL.createObjectURL(blob)
          setPreview({ url })
        } else if (material.file_type === 'txt') {
          const text = await blob.slice(0, 100_000).text()
          if (!signal.aborted) setPreview({ text })
        } else {
          setPreview({ error: 'Предпросмотр этого формата недоступен.' })
        }
      } catch (error) {
        if (!signal.aborted) {
          const message =
            error instanceof Error
              ? error.message
              : 'Не удалось открыть материал'
          setPreview({ error: message })
          showError(message, 'Предпросмотр недоступен')
        }
      }
    }
    void load()
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [material.id, material.file_type])

  return (
    <Modal
      isOpen
      title={`Предпросмотр материала: ${material.title}`}
      onClose={onClose}
      className={`${styles.dialog} ${styles.materialDialog}`}
    >
      <div className={styles.toolbar}>
        <span className={styles.format}>
          <FileText size={16} /> {materialFormat(material.file_type)}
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
      <div className={styles.document}>
        {preview?.url ? (
          <iframe src={preview.url} title={material.title} />
        ) : preview?.text !== undefined ? (
          <pre>{preview.text || 'Документ не содержит текста.'}</pre>
        ) : (
          <p role="status">{preview?.error ?? 'Загрузка материала…'}</p>
        )}
      </div>
    </Modal>
  )
}
