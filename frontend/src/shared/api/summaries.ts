import { api, apiBlob } from './http'
import { uploadMaterial } from './materials'

export interface SpaceSummaryDto {
  id: string
  space_id: string
  created_at: string
  materials: { material_id: string }[]
  summary: { content: string; word_count: number }
}

export const generateSpaceSummary = (spaceId: string) =>
  api<SpaceSummaryDto>(
    `/api/v1/spaces/${encodeURIComponent(spaceId)}/summary/generate`,
    {
      method: 'POST',
    }
  )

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
