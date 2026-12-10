import type { PDFDocumentLoadingTask } from 'pdfjs-dist'
import { ApiError } from './http'
import { getMaterialPreviewResponse } from './materials'

const chunkSize = 64 * 1024
const invalidRange = () =>
  new ApiError(502, 'Сервер вернул некорректный диапазон PDF')

function rangeInfo(response: Response) {
  const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(
    response.headers.get('Content-Range') ?? ''
  )
  if (!match) throw invalidRange()
  const [start, last, total] = match.slice(1).map(Number)
  if (
    ![start, last, total].every(Number.isSafeInteger) ||
    start < 0 ||
    last < start ||
    total <= last
  ) {
    throw invalidRange()
  }
  return { start, last, total }
}

export async function createPdfPreview(
  id: string,
  signal: AbortSignal,
  options: {
    cMapUrl: string
    standardFontDataUrl: string
    wasmUrl: string
    useWasm: boolean
  },
  onRangeError: (reason: unknown) => void
): Promise<PDFDocumentLoadingTask> {
  const { getDocument, PDFDataRangeTransport } = await import('pdfjs-dist')
  const response = await getMaterialPreviewResponse(
    id,
    signal,
    `bytes=0-${chunkSize - 1}`
  )
  if (!response.headers.get('Content-Type')?.startsWith('application/pdf')) {
    await response.body?.cancel()
    throw new ApiError(415, 'Сервер не вернул файл PDF')
  }
  const initialData = new Uint8Array(await response.arrayBuffer())
  signal.throwIfAborted()
  // A server without Range support may return the complete file with 200.
  if (response.status === 200)
    return getDocument({ ...options, data: initialData })
  const initial = rangeInfo(response)
  if (initial.start !== 0 || initial.last + 1 !== initialData.length)
    throw invalidRange()
  if (initialData.length === initial.total)
    return getDocument({ ...options, data: initialData })

  const requests = new AbortController()
  const abort = () => requests.abort()
  signal.addEventListener('abort', abort, { once: true })
  const transport = new PDFDataRangeTransport(initial.total, initialData)
  transport.abort = () => {
    requests.abort()
    signal.removeEventListener('abort', abort)
  }
  transport.requestDataRange = (begin, end) => {
    void (async () => {
      const part = await getMaterialPreviewResponse(
        id,
        requests.signal,
        `bytes=${begin}-${end - 1}`
      )
      if (part.status !== 206) {
        await part.body?.cancel()
        throw invalidRange()
      }
      const info = rangeInfo(part)
      if (
        info.start !== begin ||
        info.last + 1 !== end ||
        info.total !== initial.total
      )
        throw invalidRange()
      const bytes = new Uint8Array(await part.arrayBuffer())
      if (bytes.length !== end - begin) throw invalidRange()
      if (!requests.signal.aborted) transport.onDataRange(begin, bytes)
    })().catch((reason: unknown) => {
      if (requests.signal.aborted) return
      onRangeError(reason)
      void task.destroy().catch(() => undefined)
    })
  }
  const task = getDocument({
    ...options,
    range: transport,
    rangeChunkSize: chunkSize,
    disableAutoFetch: true,
    disableStream: true,
  })
  return task
}
