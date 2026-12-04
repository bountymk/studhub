import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DATA_CHANGED_EVENT, getMaterials } from './api/materials'

export const ownMaterialsQueryKey = (userId: string | undefined) =>
  ['own-materials', userId] as const

export function useOwnMaterials(userId: string | undefined, enabled = true) {
  const queryClient = useQueryClient()
  const active = Boolean(userId) && enabled

  useEffect(() => {
    if (!active) return

    function refresh() {
      void queryClient.invalidateQueries({
        queryKey: ownMaterialsQueryKey(userId),
      })
    }

    window.addEventListener(DATA_CHANGED_EVENT, refresh)
    return () => window.removeEventListener(DATA_CHANGED_EVENT, refresh)
  }, [active, queryClient, userId])

  return useQuery({
    queryKey: ownMaterialsQueryKey(userId),
    enabled: active,
    queryFn: async ({ signal }) => {
      const materials = await getMaterials(undefined, signal)
      return materials.filter((material) => material.user_id === userId)
    },
  })
}
