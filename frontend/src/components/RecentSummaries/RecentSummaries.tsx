import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  ChevronsUpDown,
  Share2,
  UserRound,
} from 'lucide-react'
import type { DashboardMaterialDto } from '@/shared/api/dashboard'
import { materialFormat } from '@/shared/api/materials'
import { formatSize } from '@/shared/lib/formatSize'
import { subjectLook } from '@/shared/subjects'
import styles from './RecentSummaries.module.scss'

interface RecentSummariesProps {
  items: DashboardMaterialDto[]
  spaceTitles: ReadonlyMap<string, string>
  additionsById: ReadonlyMap<string, number>
  onPreview: (item: DashboardMaterialDto) => void
  onShare: (item: DashboardMaterialDto) => void
}

const sortableColumns = [
  { key: 'uploaded', title: 'Дата загрузки' },
  { key: 'size', title: 'Объём' },
  { key: 'additions', title: 'Добавления' },
] as const
type SortKey = (typeof sortableColumns)[number]['key']

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})
const timeFormat = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
})

function formatMaterialDate(value: string, today: string, yesterday: string) {
  const date = new Date(value)
  const day = date.toDateString()
  if (day === today) return `Сегодня, ${timeFormat.format(date)}`
  if (day === yesterday) return `Вчера, ${timeFormat.format(date)}`
  return dateFormat
    .formatToParts(date)
    .filter(({ type }) => type !== 'literal')
    .map(({ value }) => value.replace(/\.$/, ''))
    .join(' ')
}

export function RecentSummaries({
  items,
  spaceTitles,
  additionsById,
  onPreview,
  onShare,
}: RecentSummariesProps) {
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({
    key: 'uploaded',
    ascending: false,
  })
  const now = new Date()
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  const formatDate = (value: string) =>
    formatMaterialDate(value, now.toDateString(), yesterday.toDateString())

  function sortValue(material: DashboardMaterialDto, key: SortKey) {
    switch (key) {
      case 'uploaded':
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

  return (
    <div
      className={styles.tableWrapper}
      role="region"
      aria-label="Список последних учебных материалов"
      tabIndex={0}
    >
      <table className={styles.table} aria-labelledby="dashboard-materials">
        <thead>
          <tr>
            <th scope="col">Формат</th>
            <th scope="col">Название материала</th>
            <th scope="col">Автор</th>
            <th scope="col">Предмет / раздел</th>
            <th scope="col">Пространство</th>
            {sortableColumns.map(({ key, title }) => {
              const active = sort.key === key
              const SortIcon = active
                ? sort.ascending
                  ? ArrowUp
                  : ArrowDown
                : ChevronsUpDown
              const canSort = items.some((item) => sortValue(item, key) != null)
              return (
                <th
                  scope="col"
                  key={key}
                  aria-sort={
                    active
                      ? sort.ascending
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                >
                  <button
                    type="button"
                    className={styles.sortButton}
                    disabled={!canSort}
                    title={
                      key === 'size'
                        ? 'Сортировать по размеру файла'
                        : undefined
                    }
                    onClick={() =>
                      setSort({ key, ascending: active && !sort.ascending })
                    }
                  >
                    {title}
                    <SortIcon size={12} aria-hidden="true" />
                  </button>
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {orderedItems.map((item) => {
            const format = materialFormat(item.file_type)
            const spaceTitle = item.space_id
              ? spaceTitles.get(item.space_id)
              : undefined
            const { theme } = subjectLook(item.subject_name)
            const additions = additionsById.get(item.id)
            const initials = item.authors?.trim().slice(0, 2)
            const size =
              item.file_size_bytes == null
                ? undefined
                : formatSize(item.file_size_bytes)
            const volume =
              item.page_count == null
                ? (size ?? '—')
                : `${item.page_count} стр.`

            return (
              <tr
                key={item.id}
                onClick={(event) => {
                  if (
                    event.target instanceof Element &&
                    event.target.closest('button')
                  )
                    return
                  event.currentTarget.querySelector('button')?.focus()
                  onPreview(item)
                }}
              >
                <td>
                  <span
                    className={styles.format}
                    data-format={format.toLowerCase()}
                  >
                    {format}
                  </span>
                </td>
                <td>
                  <button
                    type="button"
                    className={styles.title}
                    title={item.title}
                    onClick={() => onPreview(item)}
                  >
                    {item.title}
                  </button>
                  {item.description && (
                    <small
                      className={styles.description}
                      title={item.description}
                    >
                      {item.description}
                    </small>
                  )}
                </td>
                <td>
                  <div className={styles.meta}>
                    {initials && (
                      <span className={styles.avatar} aria-hidden="true">
                        {initials}
                      </span>
                    )}
                    <span
                      className={styles.truncate}
                      title={item.authors ?? undefined}
                    >
                      {item.authors || '—'}
                    </span>
                  </div>
                </td>
                <td>
                  <span
                    className={styles.subject}
                    data-subject={theme}
                    title={item.subject_name}
                  >
                    {item.subject_name}
                  </span>
                </td>
                <td>
                  {spaceTitle ? (
                    <span className={styles.space} title={spaceTitle}>
                      <span aria-hidden="true">%</span>
                      <span className={styles.truncate}>{spaceTitle}</span>
                    </span>
                  ) : (
                    <span className={styles.spacePlaceholder}>—</span>
                  )}
                </td>
                <td>
                  <time
                    className={styles.meta}
                    dateTime={item.created_at}
                    title={
                      item.created_at === item.added_at
                        ? undefined
                        : `Добавлен в пространство: ${formatDate(item.added_at)}`
                    }
                  >
                    <CalendarDays size={12} aria-hidden="true" />
                    {formatDate(item.created_at)}
                  </time>
                </td>
                <td title={size}>{volume}</td>
                <td>
                  <div className={styles.additions}>
                    <span
                      className={styles.meta}
                      title={
                        additions == null
                          ? 'Нет данных о количестве добавлений'
                          : undefined
                      }
                    >
                      <UserRound size={12} aria-hidden="true" />{' '}
                      {additions ?? '—'}
                    </span>
                    <button
                      type="button"
                      className={styles.share}
                      aria-label={`Поделиться ${item.title}`}
                      title="Поделиться"
                      onClick={() => onShare(item)}
                    >
                      <Share2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
