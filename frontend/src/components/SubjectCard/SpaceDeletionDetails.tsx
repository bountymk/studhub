import { useQuery } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { getSpace } from '@/shared/api/spaces'
import { spaceFileCount, subjectLook } from '@/shared/subjects'
import styles from './SpaceDeletionDetails.module.scss'

const russianPlural = new Intl.PluralRules('ru')

function quantity(count: number, one: string, few: string, many: string) {
  const plural = russianPlural.select(count)
  return `${count} ${plural === 'one' ? one : plural === 'few' ? few : many}`
}

export function SpaceDeletionDetails({
  space,
  blocked,
  countFiles = false,
  materialsMayBeDeleted = false,
}: {
  space: {
    id: string
    title: string
    subjectName?: string
    materialsCount: number
  }
  blocked: boolean
  countFiles?: boolean
  materialsMayBeDeleted?: boolean
}) {
  const { icon: SpaceIcon, theme } = subjectLook(space.subjectName)
  const details = useQuery({
    queryKey: ['space', space.id],
    queryFn: ({ signal }) => getSpace(space.id, signal),
    retry: false,
  })
  const materialsCount = details.data?.materials.total ?? space.materialsCount
  const testCount = details.data?.tests.length

  return (
    <>
      <div className={styles.deleteSpace}>
        <span
          className={styles.deleteIcon}
          data-subject={theme}
          aria-hidden="true"
        >
          <SpaceIcon size={17} aria-hidden="true" />
        </span>
        <div>
          <strong data-subject={theme}>{space.title}</strong>
          <small>
            {countFiles
              ? spaceFileCount(materialsCount)
              : quantity(materialsCount, 'материал', 'материала', 'материалов')}
            {testCount != null &&
              ` • ${quantity(testCount, 'тест', 'теста', 'тестов')}`}
          </small>
        </div>
      </div>
      <div className={styles.deleteWarning}>
        <strong>
          <AlertTriangle size={20} aria-hidden="true" />
          Последствия удаления:
        </strong>
        <ul>
          <li>Пространство и все созданные в нём тесты будут удалены</li>
          <li>Привязки материалов внутри пространства будут разорваны</li>
          <li>
            {blocked
              ? 'Удаление недоступно: в пространстве есть исходные файлы, которые сервер удалит вместе с ним.'
              : materialsMayBeDeleted
                ? 'Материалы без других привязок могут быть удалены'
                : 'Загруженные вами файлы сохранятся в разделе «Мои материалы»'}
          </li>
        </ul>
      </div>
    </>
  )
}
