import { api } from './http'

// типы повторяют ответы бэкенда (SubjectRead, SpaceRead)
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

export type SpaceUpdateDto = Partial<SpaceCreateDto>

export interface SubscriptionDto {
  id: string
  user_id: string
  space_id: string
  created_at: string
}

export const getSubjects = () => api<SubjectDto[]>('/subjects')

export const getMySpaces = () => api<SpaceDto[]>('/spaces')

export const getPublicSpaces = () => api<SpaceDto[]>('/spaces/public')

export const getSubscribedSpaces = () => api<SpaceDto[]>('/spaces/subscribed')

export const createSpace = (data: SpaceCreateDto) =>
  api<SpaceDto>('/spaces', { method: 'POST', body: JSON.stringify(data) })

export const updateSpace = (id: string, data: SpaceUpdateDto) =>
  api<SpaceDto>(`/spaces/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  })

export const deleteSpace = (id: string) =>
  api<void>(`/spaces/${id}`, { method: 'DELETE' })

export const subscribe = (id: string) =>
  api<SubscriptionDto>(`/spaces/${id}/subscription`, { method: 'POST' })

export const unsubscribe = (id: string) =>
  api<void>(`/spaces/${id}/subscription`, { method: 'DELETE' })
