import { SearchEmptyIcon } from './SearchEmptyIcon'
import styles from './SearchEmptyState.module.scss'

export function SearchEmptyState({
  description,
  title = 'По вашему запросу ничего не найдено',
}: {
  description: string
  title?: string
}) {
  return (
    <div className={styles.status} role="status">
      <SearchEmptyIcon prominent />
      <strong>{title}</strong>
      <p>{description}</p>
    </div>
  )
}
