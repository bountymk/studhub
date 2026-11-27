import { api, apiBlob } from './http'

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
