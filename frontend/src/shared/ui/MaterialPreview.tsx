import { DialogCloseButton } from '@/shared/ui/Modal/DialogCloseButton'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  LockKeyhole,
  Plus,
  Share2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { ApiError } from '@/shared/api/http'
import { createPdfPreview } from '@/shared/api/pdfPreview'
import {
  downloadMaterial,
  getDocumentPreview,
  getMaterialPreviewFile,
  getMaterialPreviewStructure,
  materialFormat,
  type MaterialDto,
  type PreviewSection,
  type PreviewStructure,
} from '@/shared/api/materials'
import type { SpaceDto } from '@/shared/api/spaces'
import { Modal } from './Modal'
import { MaterialPdfPage } from './MaterialPdfPage'
import { MaterialSpaceMenu } from './MaterialSpaceMenu'
import { showError, showMaterialAccessError } from './errorNoticeEvents'
import { toast } from './toasts'
import styles from './MaterialPreview.module.scss'

type Preview =
  | { kind: 'pdf'; pdf: PDFDocumentProxy }
  | { kind: 'text'; text: string }
  | { kind: 'error'; message: string; status?: number }

interface MaterialPreviewProps {
  material: MaterialDto
  onClose: () => void
  onAdd?: (space: SpaceDto) => Promise<void>
  onShare?: () => void
  initiallyShowSpaces?: boolean
  linking?: boolean
}

const zoomLevels = [50, 75, 100, 125, 150, 200]
const pdfResources = import.meta.env.DEV
  ? '/node_modules/pdfjs-dist/'
  : '/assets/pdfjs/'

function splitText(text: string, pageStarts?: number[]) {
  if (pageStarts?.length && text.length) {
    return pageStarts.map((start, index) => ({
      start,
      text: text.slice(start, pageStarts[index + 1]),
    }))
  }
  const pages = []
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 64_000, text.length)
    if (end < text.length) {
      const newline = text.lastIndexOf('\n', end - 1)
      if (newline > start) end = newline + 1
      else if (/[\uDC00-\uDFFF]/u.test(text.charAt(end))) end -= 1
    }
    pages.push({ start, text: text.slice(start, end) })
    start = end
  }
  return pages.length
    ? pages
    : [{ start: 0, text: 'Документ не содержит текста.' }]
}

function formatPreviewText(
  text: string,
  page: number,
  start: number,
  selectedOffset?: number
) {
  const lines = text.replaceAll('\f', '\n').split('\n')
  let offset = start
  const firstLine = lines.findIndex((line) => line.trim())
  let inCodeBlock = false

  return lines.map((line, index) => {
    const trimmed = line.trim()
    const content = index === lines.length - 1 ? line : `${line}\n`
    const lineOffset = offset
    offset += content.length
    if (lineOffset === selectedOffset) {
      return (
        <mark key={index} data-section-target className={styles.sectionTarget}>
          {content}
        </mark>
      )
    }
    const fence = /^`{3}[\w+-]*$/.test(trimmed)
    const code = inCodeBlock || fence || /^(?:\t| {4})\S/.test(line)
    if (fence) inCodeBlock = !inCodeBlock
    if (code) return <code key={index}>{content}</code>

    const heading =
      page === 1 &&
      index === firstLine &&
      trimmed.length <= 100 &&
      trimmed === trimmed.toUpperCase() &&
      trimmed !== trimmed.toLowerCase()
    if (heading) return <strong key={index}>{content}</strong>
    if (
      /^\d+[.)]\s/.test(trimmed) ||
      (trimmed.length <= 70 && trimmed.endsWith(':'))
    ) {
      return (
        <span key={index} className={styles.sectionLabel}>
          {content}
        </span>
      )
    }

    return content
  })
}

function previewError(reason: unknown): Extract<Preview, { kind: 'error' }> {
  return {
    kind: 'error',
    message:
      reason instanceof Error ? reason.message : 'Не удалось открыть материал',
    status: reason instanceof ApiError ? reason.status : undefined,
  }
}

export function MaterialPreview(props: MaterialPreviewProps) {
  return <MaterialPreviewDialog key={props.material.id} {...props} />
}

function MaterialPreviewDialog({
  material,
  onClose,
  onAdd,
  onShare,
  initiallyShowSpaces = false,
  linking,
}: MaterialPreviewProps) {
  const [preview, setPreview] = useState<Preview>()
  const [structure, setStructure] = useState<PreviewStructure>()
  const [section, setSection] = useState<PreviewSection>()
  const [requestedPage, setPage] = useState(1)
  const [pageInput, setPageInput] = useState<string>()
  const [zoom, setZoom] = useState(100)
  const [showSpaces, setShowSpaces] = useState(initiallyShowSpaces)
  const [downloading, setDownloading] = useState(false)
  const textViewer = useRef<HTMLPreElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const spacePicker = useRef<HTMLDivElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const downloadRequest = useRef<AbortController>(null)
  const spacesId = useId()
  const format = materialFormat(material.file_type)

  const outline = structure?.status === 'ready' ? structure : undefined
  const pages = useMemo(
    () =>
      preview?.kind === 'text'
        ? splitText(preview.text, outline?.page_starts)
        : [],
    [preview, outline]
  )
  const total = preview?.kind === 'pdf' ? preview.pdf.numPages : pages.length
  const hasPreview = total > 0
  const page = Math.max(1, Math.min(requestedPage, total))
  const textPage = pages[page - 1]
  const restricted =
    preview?.kind === 'error' &&
    (preview.status === 403 || preview.status === 404)
  const zoomIndex = zoomLevels.indexOf(zoom)

  useEffect(() => {
    const opener = document.activeElement
    closeButton.current?.focus({ preventScroll: true })
    return () => {
      downloadRequest.current?.abort()
      if (opener instanceof HTMLElement) {
        const target = opener.isConnected
          ? opener
          : document.getElementById(opener.id)
        target?.focus({ preventScroll: true })
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let pdfTask: PDFDocumentLoadingTask | undefined
    let rangeFailure: unknown
    let documentLoaded = false

    function reportError(reason: unknown) {
      if (signal.aborted) return
      setShowSpaces(false)
      const error = previewError(reason)
      setPreview(error)
      if (error.status === 403 || error.status === 404)
        showMaterialAccessError(error.status)
      else showError(error.message, 'Не удалось открыть материал')
    }

    async function load() {
      try {
        if (format === 'PDF') {
          const { GlobalWorkerOptions } = await import('pdfjs-dist')
          if (signal.aborted) return
          GlobalWorkerOptions.workerSrc = pdfWorkerUrl
          pdfTask = await createPdfPreview(
            material.id,
            signal,
            {
              cMapUrl: `${pdfResources}cmaps/`,
              standardFontDataUrl: `${pdfResources}standard_fonts/`,
              wasmUrl: `${pdfResources}wasm/`,
              useWasm: false,
            },
            (reason) => {
              rangeFailure = reason
              if (documentLoaded) reportError(reason)
            }
          )
          if (signal.aborted) {
            await pdfTask.destroy()
            return
          }
          const pdf = await pdfTask.promise
          documentLoaded = true
          if (!signal.aborted) setPreview({ kind: 'pdf', pdf })
        } else if (format === 'TXT' || format === 'DOCX') {
          const file = await getMaterialPreviewFile(
            material.id,
            signal,
            format === 'DOCX' ? 'bytes=0-0' : undefined
          )
          const text =
            format === 'DOCX'
              ? (await getDocumentPreview(material.id, signal)).text
              : await file.text()
          if (!signal.aborted) setPreview({ kind: 'text', text })
        } else {
          setPreview({
            kind: 'error',
            message: 'Предпросмотр этого файла недоступен.',
          })
          toast.warning('Предпросмотр этого файла недоступен')
        }
      } catch (reason) {
        reportError(rangeFailure ?? reason)
      }
    }

    void load()
    return () => {
      controller.abort()
      void pdfTask?.destroy().catch(() => undefined)
    }
  }, [material.id, format])

  useEffect(() => {
    if (!hasPreview) return
    const controller = new AbortController()
    let retry: ReturnType<typeof setTimeout> | undefined

    async function readStructure() {
      try {
        const result = await getMaterialPreviewStructure(
          material.id,
          controller.signal
        )
        if (controller.signal.aborted) return
        setStructure(result)
        if (result.status === 'pending') retry = setTimeout(readStructure, 2000)
      } catch {
        // The document stays readable if its optional navigation index cannot load.
      }
    }

    void readStructure()
    return () => {
      controller.abort()
      clearTimeout(retry)
    }
  }, [material.id, hasPreview])

  useEffect(() => {
    const viewer = textViewer.current
    const target = viewer?.querySelector('[data-section-target]')
    if (viewer && target) {
      viewer.scrollTop +=
        target.getBoundingClientRect().top -
        viewer.getBoundingClientRect().top -
        12
    }
  }, [page, section])

  useEffect(() => {
    if (!showSpaces) return
    function closeOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !spacePicker.current?.contains(event.target)
      ) {
        setShowSpaces(false)
      }
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [showSpaces])

  const handleRenderError = useCallback(() => {
    setPreview({
      kind: 'error',
      message: 'Не удалось отобразить страницу PDF.',
    })
    toast.error('Не удалось отобразить страницу PDF')
  }, [])

  function goToPage(value: number) {
    setSection(undefined)
    if (Number.isFinite(value))
      setPage(Math.max(1, Math.min(total, Math.trunc(value))))
    setPageInput(undefined)
  }

  function changeZoom(step: number) {
    setZoom((level) => {
      const index = zoomLevels.indexOf(level) + step
      return zoomLevels[Math.max(0, Math.min(zoomLevels.length - 1, index))]
    })
  }

  async function download() {
    const controller = new AbortController()
    downloadRequest.current = controller
    setDownloading(true)
    try {
      await downloadMaterial(material, controller.signal)
      if (!controller.signal.aborted)
        toast.success('Скачивание началось', { description: material.title })
    } catch (reason) {
      if (controller.signal.aborted) return
      if (
        reason instanceof ApiError &&
        (reason.status === 403 || reason.status === 404)
      ) {
        setShowSpaces(false)
        setPreview(previewError(reason))
        showMaterialAccessError(reason.status)
      } else {
        showError(
          reason instanceof Error ? reason.message : 'Повторите попытку',
          'Не удалось скачать материал'
        )
      }
    } finally {
      if (!controller.signal.aborted) setDownloading(false)
    }
  }

  return (
    <Modal
      isOpen
      title={`Предпросмотр материала: ${material.title}`}
      onClose={onClose}
      className={styles.dialog}
      overlayClassName={styles.overlay}
    >
      <div
        className={styles.layout}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && showSpaces) {
            event.stopPropagation()
            setShowSpaces(false)
            addButton.current?.focus()
          }

          if (event.key === 'Tab') {
            const focusable = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>(
                'button:not(:disabled), input, select, [tabindex="0"]'
              )
            ).filter((element) => element.getClientRects().length > 0)
            const first = focusable[0]
            const last = focusable.at(-1)
            if (event.shiftKey && event.target === first) {
              event.preventDefault()
              last?.focus()
            } else if (!event.shiftKey && event.target === last) {
              event.preventDefault()
              first?.focus()
            }
          }
        }}
      >
        <header className={styles.header}>
          <span className={styles.format} data-format={format}>
            {format}
          </span>
          <div className={styles.metadata}>
            <strong title={material.title}>{material.title}</strong>
            {material.authors && (
              <span title={material.authors}>{material.authors}</span>
            )}
          </div>
          {!restricted && (
            <div className={styles.actions}>
              <button
                type="button"
                disabled={!preview || downloading}
                onClick={() => void download()}
              >
                <ArrowDown size={15} aria-hidden="true" />
                {downloading ? 'Скачиваем…' : 'Скачать'}
              </button>
              {onShare && (
                <button type="button" onClick={onShare} aria-label="Поделиться">
                  <Share2 size={15} aria-hidden="true" />
                </button>
              )}
              <div ref={spacePicker} className={styles.spacePicker}>
                <button
                  type="button"
                  disabled={!total}
                  ref={addButton}
                  aria-expanded={showSpaces}
                  aria-controls={spacesId}
                  onClick={() => setShowSpaces(!showSpaces)}
                >
                  <Plus size={14} aria-hidden="true" />
                  Добавить в пространство
                </button>
                <MaterialSpaceMenu
                  id={spacesId}
                  open={showSpaces}
                  material={material}
                  onAdd={onAdd}
                  linking={linking}
                />
              </div>
            </div>
          )}
          <DialogCloseButton
            boxed
            className={styles.close}
            ref={closeButton}
            aria-label="Закрыть предпросмотр материала"
            onClick={onClose}
          />
        </header>

        <div className={styles.body}>
          {total > 0 && (
            <div className={styles.controls} data-format={format}>
              {preview?.kind === 'pdf' || total > 1 ? (
                <div className={styles.pagination}>
                  <button
                    type="button"
                    aria-label="Предыдущая страница"
                    disabled={page === 1}
                    onClick={() => goToPage(page - 1)}
                  >
                    <ArrowLeft size={15} aria-hidden="true" />
                  </button>
                  <input
                    aria-label="Номер страницы"
                    inputMode="numeric"
                    maxLength={String(total).length}
                    value={pageInput ?? String(page)}
                    onChange={(event) => {
                      if (/^\d*$/.test(event.target.value))
                        setPageInput(event.target.value)
                    }}
                    onBlur={() =>
                      goToPage(pageInput ? Number(pageInput) : page)
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur()
                    }}
                  />
                  <span>из {total}</span>
                  <button
                    type="button"
                    aria-label="Следующая страница"
                    disabled={page === total}
                    onClick={() => goToPage(page + 1)}
                  >
                    <ArrowRight size={15} aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <span>
                  1 из 1 <span aria-hidden="true">•</span>
                </span>
              )}
              {preview?.kind === 'pdf' ? (
                <select
                  aria-label="Масштаб"
                  value={zoom}
                  onChange={(event) => setZoom(Number(event.target.value))}
                >
                  {zoomLevels.map((level) => (
                    <option key={level} value={level}>
                      {level}%
                    </option>
                  ))}
                </select>
              ) : (
                <span>Размер шрифта: {zoom}%</span>
              )}
              <div className={styles.zoom}>
                <button
                  type="button"
                  aria-label={
                    preview?.kind === 'pdf'
                      ? 'Уменьшить масштаб'
                      : 'Уменьшить шрифт'
                  }
                  disabled={zoomIndex === 0}
                  onClick={() => changeZoom(-1)}
                >
                  {preview?.kind === 'pdf' ? (
                    <ZoomOut size={16} aria-hidden="true" />
                  ) : (
                    'A−'
                  )}
                </button>
                <button
                  type="button"
                  aria-label={
                    preview?.kind === 'pdf'
                      ? 'Увеличить масштаб'
                      : 'Увеличить шрифт'
                  }
                  disabled={zoomIndex === zoomLevels.length - 1}
                  onClick={() => changeZoom(1)}
                >
                  {preview?.kind === 'pdf' ? (
                    <ZoomIn size={16} aria-hidden="true" />
                  ) : (
                    'A+'
                  )}
                </button>
              </div>
              {outline?.sections.length ? (
                <div className={styles.outline}>
                  <select
                    aria-label="Перейти к разделу"
                    value=""
                    onChange={(event) => {
                      const target =
                        outline.sections[Number(event.target.value)]
                      goToPage(target.page)
                      setSection({ ...target })
                    }}
                  >
                    <option value="" disabled>
                      Оглавление
                    </option>
                    {outline.sections.map((entry, index) => (
                      <option key={index} value={index}>
                        {'  '.repeat(entry.level - 1)}
                        {entry.title} · стр. {entry.page}
                      </option>
                    ))}
                  </select>
                </div>
              ) : structure?.status === 'pending' ? (
                <span className={styles.outline} role="status">
                  Готовим оглавление…
                </span>
              ) : null}
            </div>
          )}

          {preview?.kind === 'pdf' ? (
            <MaterialPdfPage
              pdf={preview.pdf}
              pageNumber={page}
              zoom={zoom}
              onError={handleRenderError}
            />
          ) : textPage ? (
            <pre
              key={page}
              ref={textViewer}
              className={styles.text}
              tabIndex={0}
              aria-label="Текст материала"
              style={{ fontSize: `${(12 * zoom) / 100}px` }}
            >
              {formatPreviewText(
                textPage.text,
                page,
                textPage.start,
                section?.offset
              )}
            </pre>
          ) : preview?.kind === 'error' ? (
            <div className={styles.status} data-restricted={restricted}>
              {restricted && (
                <span className={styles.lock}>
                  <LockKeyhole size={36} strokeWidth={1.5} aria-hidden="true" />
                </span>
              )}
              <h3 role="alert">
                {restricted
                  ? `Нет доступа к материалу (${preview.status})`
                  : preview.message}
              </h3>
              {restricted && (
                <p>
                  Автор ограничил доступ к этому файлу или удалил его из Общего
                  каталога
                </p>
              )}
              <button type="button" onClick={onClose}>
                Закрыть
              </button>
            </div>
          ) : (
            <div className={styles.status} role="status">
              Загрузка материала…
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}
