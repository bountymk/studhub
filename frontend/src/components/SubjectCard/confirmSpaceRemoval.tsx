import { getMaterials } from '@/shared/api/materials'
import { confirmAction } from '@/shared/ui/actionDialogs'
import { SpaceDeletionDetails } from './SpaceDeletionDetails'

interface SpaceRemoval {
  id: string
  title: string
  isOwn: boolean
  subjectName?: string
  materialsCount: number
}

async function hasOriginalMaterials(spaceId: string) {
  const files = await getMaterials(spaceId)
  return files.some((file) => file.space_id === spaceId)
}

export async function confirmSpaceRemoval(
  space: SpaceRemoval,
  source: 'home' | 'spaces'
) {
  if (!space.isOwn) {
    return confirmAction('Отписаться?', space.title, 'Отписаться')
  }

  const isSpacesPage = source === 'spaces'
  const blocked = !isSpacesPage && (await hasOriginalMaterials(space.id))
  const confirmed = await confirmAction(
    'Удалить пространство?',
    undefined,
    'Удалить пространство',
    {
      danger: true,
      dashboard: true,
      confirmDisabled: blocked,
      details: (
        <SpaceDeletionDetails
          space={space}
          blocked={blocked}
          countFiles={isSpacesPage}
          materialsMayBeDeleted={isSpacesPage}
        />
      ),
    }
  )

  if (confirmed && !isSpacesPage && (await hasOriginalMaterials(space.id))) {
    throw new Error(
      'В пространстве появились загруженные файлы. Удаление недоступно, чтобы сохранить их.'
    )
  }
  return confirmed
}
