import { useQueries } from '@tanstack/react-query'
import { getMaterials, type MaterialDto } from './api/materials'
import type { SpaceDto } from './api/spaces'

export const materialSpaceQueryKey = (spaceId: string) =>
  ['catalog-space-material-ids', spaceId] as const

export function useMaterialSpaceMembership(
  material: Pick<MaterialDto, 'id' | 'space_id'>,
  spaces: SpaceDto[]
) {
  const memberships = useQueries({
    queries: spaces.map((space) => ({
      queryKey: materialSpaceQueryKey(space.id),
      queryFn: async ({ signal }: { signal: AbortSignal }) => {
        const materials = await getMaterials(space.id, signal)
        return materials.map(({ id }) => id)
      },
      enabled: space.id !== material.space_id,
    })),
  })

  return spaces.map((space, index) => {
    const membership = memberships[index]
    return {
      space,
      membership,
      added:
        space.id === material.space_id ||
        Boolean(membership.data?.includes(material.id)),
    }
  })
}
