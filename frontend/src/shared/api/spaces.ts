import { api } from './http'
import type { MaterialDto } from './materials'
import type { SpaceSummaryDto } from './summaries'
import type { SpaceTestMetadataDto } from './tests'

export interface SubjectDto {
  id: string
  name: string
}

export interface SpaceDto {
  id: string
  user_id: string
  subject_id: string
  title: string
  is_public: boolean
  created_at: string
}

export interface SpaceCreateDto {
  subject_id: string
  title: string
  is_public: boolean
}

export interface SpaceDetailsDto extends SpaceDto {
  materials: {
    items: MaterialDto[]
    total: number
    limit: number
    offset: number
  }
  tests: SpaceTestMetadataDto[]
  summaries?: { id: string; material_id: string; content: string }[]
  space_summary: SpaceSummaryDto | null
}

export type SpaceUpdateDto = Partial<SpaceCreateDto>

export interface SubscriptionDto {
  id: string
  user_id: string
  space_id: string
  created_at: string
}

const subjectOrder = [
  'Математика',
  'Программирование / ИТ',
  'Физика',
  'Биология',
  'Иностранные языки',
  'Химия',
  'Инженерия и электроника',
  'Экономика и финансы',
  'Менеджмент и бизнес',
  'Право и юриспруденция',
  'История и политология',
  'Философия и социология',
  'Психология и педагогика',
  'Медицина и анатомия',
  'Другое',
]

export async function getSubjects(signal?: AbortSignal) {
  const subjects = await api<SubjectDto[]>('/subjects', { signal })
  const order = new Map(subjectOrder.map((name, index) => [name, index]))
  order.set('Программирование', 1)
  return subjects.sort(
    (first, second) =>
      (order.get(first.name) ?? subjectOrder.length) -
        (order.get(second.name) ?? subjectOrder.length) ||
      first.name.localeCompare(second.name, 'ru')
  )
}

export const getMySpaces = (signal?: AbortSignal) =>
  api<SpaceDto[]>('/spaces', { signal })

export const getPublicSpaces = (signal?: AbortSignal) =>
  api<SpaceDto[]>('/spaces/public', { signal })

export const getSubscribedSpaces = (signal?: AbortSignal) =>
  api<SpaceDto[]>('/spaces/subscribed', { signal })

export const getSpace = (id: string, signal?: AbortSignal) =>
  api<SpaceDetailsDto>(`/spaces/${encodeURIComponent(id)}`, { signal })

export const getSpacePreview = (id: string, signal?: AbortSignal, offset = 0) =>
  api<SpaceDetailsDto>(
    `/spaces/${encodeURIComponent(id)}/preview${offset ? `?offset=${offset}` : ''}`,
    { signal }
  )

export interface PublicSpacePreviewDto extends SpaceDetailsDto {
  is_public: true
  summary_status: 'not_generated' | 'ready' | 'outdated'
}

export const getPublicSpacePreview = (
  id: string,
  signal?: AbortSignal,
  offset = 0
) =>
  api<PublicSpacePreviewDto>(
    `/api/v1/spaces/public/${encodeURIComponent(id)}/preview${offset ? `?offset=${offset}` : ''}`,
    { signal }
  )

export const createSpace = (data: SpaceCreateDto) =>
  api<SpaceDto>('/spaces', {
    method: 'POST',
    body: JSON.stringify(data),
  })

export const updateSpace = (id: string, data: SpaceUpdateDto) =>
  api<SpaceDto>(`/spaces/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  })

export const deleteSpace = (id: string) =>
  api<void>(`/spaces/${id}`, { method: 'DELETE' })

export const subscribe = (id: string) =>
  api<SubscriptionDto>(`/spaces/${id}/subscription`, {
    method: 'POST',
  })

export const unsubscribe = (id: string) =>
  api<void>(`/spaces/${id}/subscription`, {
    method: 'DELETE',
  })
