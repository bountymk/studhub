import { api, apiBlob } from './http'

export interface MaterialDto {
  id: string
  space_id: string
  subject_id: string
  user_id: string
  title: string
  file_url: string | null
  file_type: string | null
  created_at: string
  authors: string | null
  description: string | null
  page_count: number | null
  file_size_bytes: number | null
}

export function materialFormat(
  value: string | null
): 'PDF' | 'DOCX' | 'TXT' | '—' {
  const format = value?.toUpperCase()

  return format === 'PDF' || format === 'DOCX' || format === 'TXT'
    ? format
    : '—'
}

export interface CatalogMaterialDto extends MaterialDto {
  additions_count: number
}

export type CatalogSort =
  'date_desc' | 'date_asc' | 'title_asc' | 'title_desc' | 'popular' | 'size'

export interface MaterialPage {
  items: CatalogMaterialDto[]
  total: number
  limit: number
  offset: number
}

export interface DuplicateResult {
  is_duplicate: boolean
  material: MaterialDto | null
}

export const getUploadOptions = () =>
  api<{ max_size_bytes: number; allowed_extensions: string[] }>(
    '/materials/upload-options'
  )

export const DATA_CHANGED_EVENT = 'studyhub:data-changed'

export const notifyDataChanged = () =>
  window.dispatchEvent(new Event(DATA_CHANGED_EVENT))

export function getMaterials(spaceId?: string, signal?: AbortSignal) {
  const query = spaceId ? `?space_id=${encodeURIComponent(spaceId)}` : ''

  return api<MaterialDto[]>(`/materials${query}`, { signal })
}

export function getCatalog(
  options: {
    subject_id?: string
    space_id?: string
    search?: string
    sort?: CatalogSort
    limit?: number
    offset?: number
  } = {},
  signal?: AbortSignal
) {
  const query = new URLSearchParams()

  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined && value !== '') {
      query.set(key, String(value))
    }
  }

  return api<MaterialPage>(`/api/v1/materials?${query}`, { signal })
}

export function checkDuplicate(file: File, signal?: AbortSignal) {
  const body = new FormData()
  body.append('file', file)

  return api<DuplicateResult>('/materials/duplicates/check', {
    method: 'POST',
    body,
    signal,
  })
}

export function uploadMaterial(data: {
  file: File
  title: string
  author: string
  description: string
  spaceId: string
}) {
  const body = new FormData()
  body.append('file', data.file)
  body.append('title', data.title)
  body.append('authors', data.author)
  body.append('description', data.description)

  return api<MaterialDto>(`/spaces/${data.spaceId}/materials`, {
    method: 'POST',
    body,
  })
}

export const addExistingMaterial = (spaceId: string, materialId: string) =>
  api(`/spaces/${spaceId}/materials/${materialId}`, {
    method: 'POST',
  })

// Удаляет связь материала с пространством.
// Сам материал и его файл должны оставаться в системе.
export const removeMaterialFromSpace = (spaceId: string, materialId: string) =>
  api<void>(
    `/api/v1/spaces/${encodeURIComponent(spaceId)}/materials/${encodeURIComponent(materialId)}`,
    {
      method: 'DELETE',
    }
  )

export const getDownloadLink = (id: string) =>
  api<{ url: string; expires_at: string }>(
    `/api/v1/materials/${id}/download-link`,
    { method: 'POST' }
  )

export async function downloadMaterial(material: MaterialDto) {
  const blob = await getMaterialFile(material.id)
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')

  anchor.href = url
  anchor.download = `${material.title}.${material.file_type ?? 'bin'}`
  anchor.click()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function getMaterialFile(id: string, signal?: AbortSignal) {
  return apiBlob(`/materials/${encodeURIComponent(id)}/file`, { signal })
}

export function getDocumentPreview(id: string, signal?: AbortSignal) {
  return api<{ text: string }>(`/materials/${encodeURIComponent(id)}/preview`, { signal })
}

export interface DocumentStructure {
  format: 'pdf' | 'docx' | 'txt'
  page_count: number
  sections: { title: string; level: number; page: number; line: number | null }[]
  pages: string[] | null
}

export function getDocumentStructure(id: string, signal?: AbortSignal) {
  return api<{
    status: 'pending' | 'ready' | 'unavailable'
    structure: DocumentStructure | null
  }>(`/materials/${encodeURIComponent(id)}/structure`, { signal })
}

export async function shareMaterial(id: string) {
  const link = await getDownloadLink(id)

  try {
    await navigator.clipboard.writeText(link.url)
    window.alert('Ссылка скопирована. Она действует 5 минут.')
  } catch {
    window.prompt('Ссылка действует 5 минут', link.url)
  }
}
