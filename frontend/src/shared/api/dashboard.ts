import { api } from './http'
import { getCatalog, type MaterialDto } from './materials'
import type { SpaceDto } from './spaces'

export interface DashboardSpaceDto extends SpaceDto {
  subject_name: string
  is_own: boolean
  materials_count: number
  last_activity_at: string
}

export interface DashboardMaterialDto extends MaterialDto {
  subject_name: string
  added_at: string
}

interface DashboardDto {
  spaces: DashboardSpaceDto[]
  recent_materials: DashboardMaterialDto[]
}

// Макет показывает один ряд из пяти карточек на широком экране.
export const dashboardSpacesLimit = 5
const availableSpacesLimit = 100
const recentMaterialsLimit = 20

export const getDashboard = (signal?: AbortSignal) => {
  const params = new URLSearchParams({
    spaces_limit: String(availableSpacesLimit),
    materials_limit: String(recentMaterialsLimit),
  })
  return api<DashboardDto>(`/api/v1/dashboard?${params}`, { signal })
}

export async function getDashboardMaterialAdditions(
  material: Pick<MaterialDto, 'id' | 'subject_id' | 'title'>,
  signal: AbortSignal
) {
  const search = material.title.trim().slice(0, 200)
  let offset = 0
  for (;;) {
    const page = await getCatalog(
      { subject_id: material.subject_id, search, limit: 100, offset },
      signal
    )
    const match = page.items.find((item) => item.id === material.id)
    if (match) return match.additions_count

    offset += page.items.length
    if (page.items.length === 0 || offset >= page.total) return null
  }
}
