import { useQueries } from '@tanstack/react-query'
import type { MaterialDto } from './api/materials'
import type { SpaceDto } from './api/spaces'
import { spaceMaterialsQuery } from './workspaceQueries'

export function useMaterialSpaceMembership(
  material: Pick<MaterialDto, 'id' | 'space_id'>,
  spaces: SpaceDto[]
) {
  const memberships = useQueries({
    queries: spaces.map((space) => ({
      ...spaceMaterialsQuery(space.id),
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
        Boolean(membership.data?.some(({ id }) => id === material.id)),
    }
  })
}
