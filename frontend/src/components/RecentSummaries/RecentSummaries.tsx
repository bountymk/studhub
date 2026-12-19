import { useRef, useState } from 'react'
import type { DashboardMaterialDto } from '@/shared/api/dashboard'
import {
  AddMaterialButton,
  MaterialRow,
  MaterialsTable,
} from '@/components/MaterialsTable/MaterialsTable'
import {
  compareMaterialValues,
  defaultMaterialSort,
  materialSortColumns,
  nextMaterialSort,
  type MaterialSort,
} from '@/shared/lib/materialSort'
import styles from './RecentSummaries.module.scss'

interface RecentSummariesProps {
  items: DashboardMaterialDto[]
  spaceTitles: ReadonlyMap<string, string>
  spaceSubjects: ReadonlyMap<string, string>
  additionsById: ReadonlyMap<string, number>
  onPreview: (item: DashboardMaterialDto) => void
  onAdd: (item: DashboardMaterialDto) => void
}

type DashboardSortColumn = (typeof materialSortColumns)[number]

export function RecentSummaries({
  items,
  spaceTitles,
  spaceSubjects,
  additionsById,
  onPreview,
  onAdd,
}: RecentSummariesProps) {
  const [sort, setSort] =
    useState<MaterialSort<DashboardSortColumn>>(defaultMaterialSort)
  const scrollArea = useRef<HTMLDivElement>(null)

  function sortValue(material: DashboardMaterialDto, key: DashboardSortColumn) {
    switch (key) {
      case 'title':
        return material.title
      case 'date':
        return Date.parse(material.created_at)
      case 'size':
        return material.file_size_bytes
      case 'additions':
        return additionsById.get(material.id)
    }
  }

  const orderedItems = [...items].sort((a, b) =>
    compareMaterialValues(
      sortValue(a, sort.key),
      sortValue(b, sort.key),
      sort.direction
    )
  )

  return (
    <div
      className={styles.materials}
      ref={scrollArea}
      role="region"
      aria-label="Список последних учебных материалов"
      tabIndex={0}
    >
      <MaterialsTable
        label="Последние учебные материалы"
        sorts={Object.fromEntries(
          materialSortColumns.map((key) => [
            key,
            {
              direction: sort.key === key ? sort.direction : undefined,
              disabled: !items.some((item) => sortValue(item, key) != null),
              onClick: () => {
                setSort((current) => nextMaterialSort(current, key))
                scrollArea.current?.scrollTo({ top: 0 })
              },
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
