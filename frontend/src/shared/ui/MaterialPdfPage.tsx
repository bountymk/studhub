import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import styles from './MaterialPreview.module.scss'

export function MaterialPdfPage({
  pdf,
  pageNumber,
  zoom,
  onError,
}: {
  pdf: PDFDocumentProxy
  pageNumber: number
  zoom: number
  onError: () => void
}) {
  const viewer = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useEffect(() => {
    const element = viewer.current
    if (!element) return

    const observer = new ResizeObserver(([entry]) => {
      const { inlineSize: width, blockSize: height } = entry.borderBoxSize[0]
      setSize((previous) =>
        previous.width === width && previous.height === height
          ? previous
          : { width, height }
      )
    })
    observer.observe(element, { box: 'border-box' })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    viewer.current?.scrollTo(0, 0)
  }, [pageNumber])

  useEffect(() => {
    const element = canvas.current
    if (!element || !size.width || !size.height) return

    let active = true
    let renderTask: RenderTask | undefined
    async function render(target: HTMLCanvasElement) {
      const page = await pdf.getPage(pageNumber)
      if (!active) return

      const original = page.getViewport({ scale: 1 })
      const fit = Math.min(
        Math.min(size.width, 620) / original.width,
        size.height / original.height
      )
      const viewport = page.getViewport({ scale: (fit * zoom) / 100 })
      const density = Math.min(window.devicePixelRatio || 1, 2)

      target.width = Math.ceil(viewport.width * density)
      target.height = Math.ceil(viewport.height * density)
      target.style.width = `${viewport.width}px`
      target.style.height = `${viewport.height}px`
      renderTask = page.render({
        canvas: target,
        viewport,
        transform: [density, 0, 0, density, 0, 0],
      })
      await renderTask.promise
    }

    void render(element).catch(() => {
      if (active) onError()
    })

    return () => {
      active = false
      renderTask?.cancel()
    }
  }, [pdf, pageNumber, zoom, size, onError])

  return (
    <div
      ref={viewer}
      className={styles.pdfViewer}
      tabIndex={0}
      aria-label="Область просмотра PDF"
    >
      <div className={styles.pdfPage}>
        <canvas ref={canvas} role="img" aria-label={`Страница ${pageNumber}`} />
      </div>
    </div>
  )
}
