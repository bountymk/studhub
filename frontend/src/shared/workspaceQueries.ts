import { queryOptions } from '@tanstack/react-query'
import { getMaterials, getUploadOptions } from './api/materials'
import {
  getMySpaces,
  getPublicSpaces,
  getSubjects,
  getSubscribedSpaces,
} from './api/spaces'

export const subjectsQuery = queryOptions({
  queryKey: ['subjects'],
  queryFn: ({ signal }) => getSubjects(signal),
  staleTime: 30 * 60_000,
  gcTime: 30 * 60_000,
})

export const ownSpacesQueryOptions = (userId?: string) =>
  queryOptions({
    queryKey: ['catalog-own-spaces', userId],
    queryFn: ({ signal }) => getMySpaces(signal),
    enabled: Boolean(userId),
  })

export const publicSpacesQuery = queryOptions({
  queryKey: ['public-spaces'],
  queryFn: ({ signal }) => getPublicSpaces(signal),
})

export const subscribedSpacesQueryOptions = (userId?: string) =>
  queryOptions({
    queryKey: ['subscribed-spaces', userId],
    queryFn: ({ signal }) => getSubscribedSpaces(signal),
    enabled: Boolean(userId),
  })

export const spaceMaterialsQuery = (spaceId: string) =>
  queryOptions({
    queryKey: ['space-materials', spaceId],
    queryFn: ({ signal }) => getMaterials(spaceId, signal),
  })

export const uploadOptionsQuery = queryOptions({
  queryKey: ['upload-options'],
  queryFn: getUploadOptions,
  staleTime: 5 * 60_000,
})
