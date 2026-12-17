import { useQueries, useQuery } from '@tanstack/react-query'
import type { SpaceDto } from './api/spaces'
import { useSession } from './auth/useSession'
import {
  ownSpacesQueryOptions,
  spaceMaterialsQuery,
  subjectsQuery,
  subscribedSpacesQueryOptions,
} from './workspaceQueries'

export interface WorkspaceSpace extends SpaceDto {
  isOwn: boolean
  filesCount: number
}

export function useWorkspaceData() {
  const { session } = useSession()
  const userId = session?.user.id
  const own = useQuery(ownSpacesQueryOptions(userId))
  const subscribed = useQuery(subscribedSpacesQueryOptions(userId))
  const subjects = useQuery(subjectsQuery)
  const spaces = [
    ...(own.data ?? []).map((space) => ({ ...space, isOwn: true })),
    ...(subscribed.data ?? []).map((space) => ({ ...space, isOwn: false })),
  ]
  const contents = useQueries({
    queries: spaces.map(({ id }) => spaceMaterialsQuery(id)),
  })
  const queries = [own, subscribed, subjects, ...contents]

  return {
    spaces: spaces.map((space, index): WorkspaceSpace => ({
      ...space,
      filesCount: contents[index].data?.length ?? 0,
    })),
    subjects: subjects.data ?? [],
    loading: queries.some((query) => query.isPending),
    error: queries.find((query) => query.isError)?.error?.message ?? '',
  }
}
