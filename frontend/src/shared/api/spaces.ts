
import { api } from './http'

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

export const getSubjects = (signal?: AbortSignal) =>
  api<SubjectDto[]>('/subjects', { signal })

export const getMySpaces = (signal?: AbortSignal) =>
  api<SpaceDto[]>('/spaces', { signal })

export const getPublicSpaces = (signal?: AbortSignal) =>
  api<SpaceDto[]>('/spaces/public', { signal })

export const getSubscribedSpaces = (signal?: AbortSignal) =>
  api<SpaceDto[]>('/spaces/subscribed', { signal })

export const getSpace = (id: string, signal?: AbortSignal) =>
  api<SpaceDto>(`/spaces/${id}`, { signal })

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
