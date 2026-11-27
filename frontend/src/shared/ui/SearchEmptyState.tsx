import { SearchEmptyIcon } from './SearchEmptyIcon'
import styles from './SearchEmptyState.module.scss'

export function SearchEmptyState({ description }: { description: string }) {
  return (
    <div className={styles.status} role="status">
      <SearchEmptyIcon prominent />
      <strong>По вашему запросу ничего не найдено</strong>
      <p>{description}</p>
    </div>
  )
}
