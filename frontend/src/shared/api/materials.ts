import { api, apiBlob, apiResponse } from './http'
import { API_URL } from './baseUrl'
import { toast } from '../ui/toasts'

export interface MaterialDto {
  id: string
  space_id: string | null
  subject_id: string
  user_id: string
  is_public: boolean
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
  | 'date_desc'
  | 'date_asc'
  | 'title_asc'
  | 'title_desc'
  | 'popular'
  | 'popular_asc'
  | 'size'
  | 'size_asc'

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

export type WorkspaceChange = 'materials' | 'spaces' | 'subscriptions' | 'tests'

export const notifyDataChanged = (kind: WorkspaceChange = 'materials') =>
  window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT, { detail: kind }))

export function getMaterials(spaceId?: string, signal?: AbortSignal) {
  const query = spaceId ? `?space_id=${encodeURIComponent(spaceId)}` : ''

  return api<MaterialDto[]>(`/materials${query}`, { signal })
}

export interface MyMaterialsPage {
  items: MaterialDto[]
  next_cursor: string | null
  has_more: boolean
  limit: number
}

export function getMyMaterialsPage(
  options: {
    search?: string
    privacy?: 'all' | 'public' | 'private'
    subject_id?: string
    limit?: number
    cursor?: string
  } = {},
  signal?: AbortSignal
) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined && value !== '') query.set(key, String(value))
  }
  return api<MyMaterialsPage>(`/api/v1/users/me/materials?${query}`, { signal })
}

export async function getMyMaterials(signal?: AbortSignal) {
  const materials: MaterialDto[] = []
  let cursor: string | undefined
  do {
    const page = await getMyMaterialsPage({ limit: 100, cursor }, signal)
    materials.push(...page.items)
    cursor = page.has_more ? (page.next_cursor ?? undefined) : undefined
  } while (cursor)
  return materials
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

export const MAX_BATCH_FILES = 5

export function uploadMaterials(
  spaceId: string,
  files: File[],
  isPublic?: boolean,
  subjectId?: string
) {
  const body = new FormData()
  body.append('space_id', spaceId)
  for (const file of files) body.append('files', file)
  if (isPublic !== undefined) body.append('is_public', String(isPublic))
  if (subjectId) body.append('subject_id', subjectId)

  return api<MaterialDto[]>('/api/v1/materials/upload', {
    method: 'POST',
    body,
  })
}

export function uploadMaterial(data: {
  file: File
  title: string
  author: string
  description: string
  spaceId: string
  isPublic?: boolean
  subjectId?: string
}) {
  const body = new FormData()
  body.append('file', data.file)
  body.append('title', data.title)
  body.append('authors', data.author)
  body.append('description', data.description)
  if (data.isPublic !== undefined)
    body.append('is_public', String(data.isPublic))
  if (data.subjectId) body.append('subject_id', data.subjectId)

  return api<MaterialDto>(`/spaces/${data.spaceId}/materials`, {
    method: 'POST',
    body,
  })
}

export const addExistingMaterial = (spaceId: string, materialId: string) =>
  api(
    `/spaces/${encodeURIComponent(spaceId)}/materials/${encodeURIComponent(materialId)}`,
    {
      method: 'POST',
    }
  )

export const linkCatalogMaterial = addExistingMaterial

export interface MaterialUpdateDto {
  title?: string
  subject_id?: string
  space_id?: string
  authors?: string
  is_public?: boolean
}

export function updateMaterial(id: string, changes: MaterialUpdateDto) {
  return api<MaterialDto>(`/api/v1/materials/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(changes),
  })
}

export function updateMaterialPrivacy(id: string, isPublic: boolean) {
  return api<MaterialDto>(
    `/api/v1/materials/${encodeURIComponent(id)}/privacy`,
    {
      method: 'PATCH',
      body: JSON.stringify({ is_public: isPublic }),
    }
  )
}

export const deleteMaterial = (id: string) =>
  api<void>(`/materials/${encodeURIComponent(id)}`, { method: 'DELETE' })

// Удаляет связь материала с пространством.
// Сам материал и его файл должны оставаться в системе.
export const removeMaterialFromSpace = (spaceId: string, materialId: string) =>
  api<void>(
    `/api/v1/spaces/${encodeURIComponent(spaceId)}/materials/${encodeURIComponent(materialId)}`,
    {
      method: 'DELETE',
    }
  )

export async function getDownloadLink(id: string) {
  const path = `/api/v1/materials/${encodeURIComponent(id)}`
  const link = await api<{ url: string; expires_at: string }>(
    `${path}/download-link`,
    { method: 'POST' }
  )
  // За Docker/nginx адрес ответа может быть внутренним. Подпись сохраняем,
  // а внешний адрес и префикс берём из настроенного адреса API клиента.
  const url = new URL(`${API_URL}${path}/file`, window.location.origin)
  url.search = new URL(link.url, window.location.origin).search
  return { ...link, url: url.href }
}

export async function downloadMaterial(
  material: MaterialDto,
  signal?: AbortSignal
) {
  const blob = await getMaterialFile(material.id, signal)
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  const extension = `.${material.file_type ?? 'bin'}`

  anchor.href = url
  anchor.download = material.title
    .toLowerCase()
    .endsWith(extension.toLowerCase())
    ? material.title
    : `${material.title}${extension}`
  anchor.click()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function getMaterialFile(id: string, signal?: AbortSignal) {
  return apiBlob(`/materials/${encodeURIComponent(id)}/file`, { signal })
}

export function getMaterialPreviewFile(
  id: string,
  signal: AbortSignal,
  range?: string
) {
  return apiBlob(
    `/api/v1/catalog/materials/${encodeURIComponent(id)}/preview`,
    {
      signal,
      cache: 'no-store',
      headers: range ? { Range: range } : undefined,
    }
  )
}

export function getMaterialPreviewResponse(
  id: string,
  signal: AbortSignal,
  range: string
) {
  return apiResponse(
    `/api/v1/catalog/materials/${encodeURIComponent(id)}/preview`,
    {
      signal,
      cache: 'no-store',
      headers: { Range: range },
    }
  )
}

export type PreviewSection = {
  title: string
  page: number
  level: number
  offset?: number
}

export type PreviewStructure =
  | { status: 'pending' | 'unavailable' }
  | {
      status: 'ready'
      page_count: number
      page_starts?: number[]
      sections: PreviewSection[]
    }

export function getMaterialPreviewStructure(id: string, signal: AbortSignal) {
  return api<PreviewStructure>(
    `/api/v1/catalog/materials/${encodeURIComponent(id)}/preview-structure`,
    { signal, cache: 'no-store' }
  )
}

export function getDocumentPreview(id: string, signal?: AbortSignal) {
  return api<{ text: string }>(`/materials/${encodeURIComponent(id)}/preview`, {
    signal,
  })
}

export async function shareMaterial(id: string) {
  const link = await getDownloadLink(id)

  try {
    await navigator.clipboard.writeText(link.url)
    toast.success('Ссылка скопирована', {
      description: 'Она действует 5 минут.',
    })
  } catch {
    toast.info('Скопируйте ссылку. Она действует 5 минут.', {
      description: link.url,
      selectableDescription: true,
    })
  }
}
