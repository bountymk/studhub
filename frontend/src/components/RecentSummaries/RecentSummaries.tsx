import { useState } from 'react'
import type { DashboardMaterialDto } from '@/shared/api/dashboard'
import {
  AddMaterialButton,
  MaterialRow,
  MaterialsTable,
  type MaterialSortColumn,
} from '@/components/MaterialsTable/MaterialsTable'
import styles from './RecentSummaries.module.scss'

interface RecentSummariesProps {
  items: DashboardMaterialDto[]
  spaceTitles: ReadonlyMap<string, string>
  spaceSubjects: ReadonlyMap<string, string>
  additionsById: ReadonlyMap<string, number>
  onPreview: (item: DashboardMaterialDto) => void
  onAdd: (item: DashboardMaterialDto) => void
}

export function RecentSummaries({
  items,
  spaceTitles,
  spaceSubjects,
  additionsById,
  onPreview,
  onAdd,
}: RecentSummariesProps) {
  const [sort, setSort] = useState<{
    key: MaterialSortColumn
    ascending: boolean
  }>({
    key: 'date',
    ascending: false,
  })

  function sortValue(material: DashboardMaterialDto, key: MaterialSortColumn) {
    switch (key) {
      case 'date':
        return Date.parse(material.created_at)
      case 'size':
        return material.file_size_bytes
      case 'additions':
        return additionsById.get(material.id)
    }
  }

  const orderedItems = [...items].sort((a, b) => {
    const first = sortValue(a, sort.key)
    const second = sortValue(b, sort.key)
    if (first == null) return second == null ? 0 : 1
    if (second == null) return -1
    return sort.ascending ? first - second : second - first
  })

  const columns = ['date', 'size', 'additions'] as const
  return (
    <div
      className={styles.materials}
      role="region"
      aria-label="Список последних учебных материалов"
      tabIndex={0}
    >
      <MaterialsTable
        label="Последние учебные материалы"
        sorts={Object.fromEntries(
          columns.map((key) => [
            key,
            {
              direction:
                sort.key === key
                  ? sort.ascending
                    ? 'ascending'
                    : 'descending'
                  : undefined,
              disabled: !items.some((item) => sortValue(item, key) != null),
              onClick: () =>
                setSort({
                  key,
                  ascending: sort.key === key && !sort.ascending,
                }),
            },
          ])
        )}
      >
        {orderedItems.map((item) => (
          <MaterialRow
            key={item.id}
            material={item}
            subject={item.subject_name}
            spaceTitle={
              item.space_id ? spaceTitles.get(item.space_id) : undefined
            }
            spaceSubject={
              (item.space_id && spaceSubjects.get(item.space_id)) ||
              item.subject_name
            }
            additions={additionsById.get(item.id)}
            addedAt={item.added_at}
            sizeInBytes={sort.key === 'size'}
            previewOnRowClick
            onPreview={() => onPreview(item)}
            actions={
              <AddMaterialButton
                aria-label={'Добавить в пространство: ' + item.title}
                title="Добавить в пространство"
                onClick={() => onAdd(item)}
              />
            }
          />
        ))}
      </MaterialsTable>
    </div>
  )
}
