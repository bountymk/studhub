import { useQuery } from '@tanstack/react-query'
import { getMyMaterials } from './api/materials'

export const ownMaterialsQueryKey = (userId: string | undefined) =>
  ['own-materials', userId] as const

export function useOwnMaterials(userId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ownMaterialsQueryKey(userId),
    enabled: Boolean(userId) && enabled,
    queryFn: ({ signal }) => getMyMaterials(signal),
  })
}
