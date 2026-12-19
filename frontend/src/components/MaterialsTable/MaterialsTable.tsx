import { useRef, type ReactNode } from 'react'
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  Calendar,
  Lock,
  Plus,
  Users,
} from 'lucide-react'
import { materialFormat, type MaterialDto } from '@/shared/api/materials'
import { formatSize } from '@/shared/lib/formatSize'
import type {
  MaterialSortColumn,
  SortDirection,
} from '@/shared/lib/materialSort'
import { subjectLook } from '@/shared/subjects'
import styles from './MaterialsTable.module.scss'

const columns = [
  ['format', 'Формат'],
  ['title', 'Название материала'],
  ['author', 'Автор'],
  ['subject', 'Предмет / раздел'],
  ['space', 'Пространство'],
  ['date', 'Дата загрузки'],
  ['size', 'Объём'],
  ['additions', 'Добавления'],
  ['access', 'Доступ'],
  ['actions', 'Действия'],
] as const

interface ColumnSort {
  direction?: SortDirection
  onClick: () => void
  disabled?: boolean
}

type ColumnKey = (typeof columns)[number][0]

const sortTitles: Partial<Record<ColumnKey, string>> = {
  title: 'Сортировать по названию',
  size: 'Сортировать по размеру файла',
  access: 'Сортировать по приватности пространства',
}
const sortIconsByDirection = { ascending: ArrowUp, descending: ArrowDown }

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})

export function MaterialsTable({
  label,
  children,
  sorts,
  inventory = false,
  busy,
}: {
  label: string
  children: ReactNode
  sorts?: Partial<Record<MaterialSortColumn, ColumnSort>>
  inventory?: boolean
  busy?: boolean
}) {
  const columnSorts: Partial<Record<ColumnKey, ColumnSort>> | undefined = sorts

  return (
    <div className={styles.frame} data-inventory={inventory || undefined}>
      <table
        className={styles.table}
        role="table"
        aria-label={label}
        aria-busy={busy}
      >
        <thead role="rowgroup">
          <tr role="row" className={styles.tableHeader}>
            {columns.map(([key, title]) => {
              if (key === 'access' && !inventory) return null
              const sort = columnSorts?.[key]
              const SortIcon = sort?.direction
                ? sortIconsByDirection[sort.direction]
                : ArrowDownUp
              return (
                <th
                  key={key}
                  role="columnheader"
                  scope="col"
                  data-column={key}
                  aria-sort={sort?.direction}
                >
                  {sort ? (
                    <button
                      type="button"
                      className={styles.sortButton}
                      disabled={sort.disabled}
                      aria-pressed={Boolean(sort.direction)}
                      onClick={sort.onClick}
                      title={sortTitles[key]}
                    >
                      {title}
                      <SortIcon size={10} aria-hidden="true" />
                    </button>
                  ) : key === 'actions' && !inventory ? (
                    <span className={styles.visuallyHidden}>{title}</span>
                  ) : (
                    title
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody role="rowgroup">{children}</tbody>
      </table>
    </div>
  )
}

export function MaterialRow({
  material,
  subject,
  spaceTitle,
  spaceSubject = subject,
  additions,
  access,
  sizeInBytes = false,
  addedAt,
  previewId,
  onPreview,
  onOpenSpace,
  previewOnRowClick = false,
  actions,
}: {
  material: MaterialDto
  subject?: string
  spaceTitle?: string
  spaceSubject?: string
  additions?: number | string
  access?: ReactNode
  sizeInBytes?: boolean
  addedAt?: string
  previewId?: { icon: string; title: string }
  onPreview: () => void
  onOpenSpace?: () => void
  previewOnRowClick?: boolean
  actions: ReactNode
}) {
  const {
    title,
    authors,
    description,
    created_at,
    file_size_bytes,
    page_count,
  } = material
  const titleButton = useRef<HTMLButtonElement>(null)
  const format = materialFormat(material.file_type)
  const size = file_size_bytes == null ? undefined : formatSize(file_size_bytes)
  const author = authors?.trim() || 'Не указан'
  const initials =
    author.toLocaleLowerCase('ru') === 'не указан'
      ? '-'
      : author
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part[0])
          .join('')
  const { icon: SpaceIcon, theme: spaceTheme } = subjectLook(spaceSubject)
  const { theme: subjectTheme } = subjectLook(subject)
  const spaceContent = (
    <>
      <SpaceIcon size={14} aria-hidden="true" />
      <span>{spaceTitle}</span>
    </>
  )

  return (
    <tr
      role="row"
      className={styles.row}
      onClick={
        previewOnRowClick
          ? (event) => {
              if (
                event.target instanceof Element &&
                event.target.closest('button, a')
              )
                return
              titleButton.current?.focus()
              onPreview()
            }
          : undefined
      }
    >
      <td role="cell">
        <button
          type="button"
          id={previewId ? `${previewId.icon}-${material.id}` : undefined}
          className={styles.format}
          data-format={format.toLowerCase()}
          aria-label={`Предпросмотр материала: ${title}`}
          onClick={onPreview}
        >
          {format}
        </button>
      </td>
      <td role="cell">
        <div className={styles.titleCol}>
          <button
            type="button"
            className={styles.title}
            ref={titleButton}
            title={title}
            onClick={onPreview}
            id={previewId ? `${previewId.title}-${material.id}` : undefined}
          >
            {title}
          </button>
          {description && (
            <span className={styles.description} title={description}>
              {description}
            </span>
          )}
        </div>
      </td>
      <td role="cell" data-column="author">
        <div className={styles.authorCol}>
          <span className={styles.avatar} aria-hidden="true">
            {initials}
          </span>
          <span className={styles.authorName} title={author}>
            {author}
          </span>
        </div>
      </td>
      <td role="cell" data-column="subject">
        {subject ? (
          <span
            className={styles.subjectTag}
            data-subject={subjectTheme}
            title={subject}
          >
            {subject}
          </span>
        ) : (
          <span>—</span>
        )}
      </td>
      <td role="cell" data-column="space">
        {spaceTitle ? (
          onOpenSpace ? (
            <button
              type="button"
              className={styles.spaceBadge}
              data-subject={spaceTheme}
              title={spaceTitle}
              onClick={onOpenSpace}
            >
              {spaceContent}
            </button>
          ) : (
            <span
              className={styles.spaceBadge}
              data-subject={spaceTheme}
              title={spaceTitle}
            >
              {spaceContent}
            </span>
          )
        ) : (
          <span>—</span>
        )}
      </td>
      <td role="cell" data-column="date">
        <time
          className={styles.metaCol}
          dateTime={created_at}
          title={
            addedAt && addedAt !== created_at
              ? `Добавлен в пространство: ${dateFormat.format(new Date(addedAt))}`
              : undefined
          }
        >
          <Calendar size={14} aria-hidden="true" />
          {dateFormat.format(new Date(created_at))}
        </time>
      </td>
      <td role="cell" data-column="size" title={size}>
        {sizeInBytes || page_count == null
          ? (size ?? '—')
          : `${page_count} стр.`}
      </td>
      <td role="cell" data-column="additions">
        <span className={styles.metaCol}>
          {access && !material.is_public ? (
            <>
              <Lock size={14} aria-hidden="true" />
              Скрыт
            </>
          ) : (
            <>
              <Users size={14} aria-hidden="true" />
              {additions ?? '—'}
            </>
          )}
        </span>
      </td>
      {access && (
        <td role="cell" data-column="access">
          {access}
        </td>
      )}
      <td role="cell" data-column="actions">
        {actions}
      </td>
    </tr>
  )
}

export function AddMaterialButton(
  props: Omit<React.ComponentProps<'button'>, 'type' | 'children' | 'className'>
) {
  return (
    <button type="button" className={styles.addButton} {...props}>
      <Plus size={20} aria-hidden="true" />
    </button>
  )
}
