export const materialSortColumns = [
  'title',
  'date',
  'size',
  'additions',
] as const

export type MaterialSortColumn = (typeof materialSortColumns)[number] | 'access'
export type SortDirection = 'ascending' | 'descending'

export interface MaterialSort<
  Column extends MaterialSortColumn = MaterialSortColumn,
> {
  key: Column | 'date'
  direction: SortDirection
}

export const defaultMaterialSort = {
  key: 'date',
  direction: 'descending',
} as const

export function nextMaterialSort<Column extends MaterialSortColumn>(
  current: MaterialSort<Column>,
  key: Column
): MaterialSort<Column> {
  if (key === 'title' || key === 'access') {
    if (current.key !== key) return { key, direction: 'ascending' }
    if (current.direction === 'ascending')
      return { key, direction: 'descending' }
    return defaultMaterialSort
  }

  return {
    key,
    direction:
      current.key === key && current.direction === 'descending'
        ? 'ascending'
        : 'descending',
  }
}

const titleCollator = new Intl.Collator('ru', { sensitivity: 'accent' })
type SortValue = string | number | null | undefined

export function compareMaterialValues(
  first: SortValue,
  second: SortValue,
  direction: SortDirection
) {
  if (first == null) return second == null ? 0 : 1
  if (second == null) return -1

  const comparison =
    typeof first === 'number' && typeof second === 'number'
      ? first - second
      : titleCollator.compare(String(first), String(second))
  return direction === 'ascending' ? comparison : -comparison
}
