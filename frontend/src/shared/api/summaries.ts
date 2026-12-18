import { api, apiBlob, ApiError } from './http'
import { uploadMaterial } from './materials'

export interface SpaceSummaryDto {
  id: string
  space_id: string
  created_at: string
  materials: { material_id: string }[]
  summary: { content: string; word_count: number }
}

type SummaryJob =
  | { id: string; status: 'queued' | 'running' | 'succeeded' }
  | {
      id: string
      status: 'failed'
      error: { http_status: number; message: string }
    }

export async function generateSpaceSummary(spaceId: string) {
  const { id } = await api<SummaryJob>(
    `/api/v1/spaces/${encodeURIComponent(spaceId)}/summary/jobs`,
    { method: 'POST' }
  )
  const jobPath = `/api/v1/jobs/${encodeURIComponent(id)}`
  const deadline = Date.now() + 10 * 60 * 1000
  while (Date.now() < deadline) {
    const job = await api<SummaryJob>(jobPath)
    if (job.status === 'succeeded') {
      return api<SpaceSummaryDto>(`${jobPath}/result`)
    }
    if (job.status === 'failed') {
      throw new ApiError(job.error.http_status, job.error.message)
    }
    await new Promise((resolve) => setTimeout(resolve, 1500))
  }
  throw new ApiError(504, 'Выжимка ещё обрабатывается. Проверьте пространство позже.')
}

export const exportSpaceSummary = (spaceId: string) =>
  apiBlob(`/api/v1/spaces/${encodeURIComponent(spaceId)}/summary/export-pdf`)

export function saveSummaryCopy(
  spaceId: string,
  sourceTitle: string,
  summary: { title: string; content: string }
) {
  const title = Array.from(`Выжимка: ${summary.title}`).slice(0, 200).join('')
  const description = `Выжимка из пространства «${sourceTitle}»`
  // The upload API checks file contents globally, even across private spaces.
  const spacePath = `/spaces/${encodeURIComponent(spaceId)}`
  const file = new File(
    [`${summary.content}\n\nКопия сохранена в пространстве ${spacePath}\n`],
    'summary.txt',
    { type: 'text/plain' }
  )

  return uploadMaterial({ file, title, author: '', description, spaceId })
}
