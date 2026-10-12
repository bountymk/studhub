import { Search } from 'lucide-react'
import styles from './Header.module.scss'

interface HeaderProps {
  search: string
  onSearchChange: (value: string) => void
}

export function Header({ search, onSearchChange }: HeaderProps) {
  return (
    <header className={styles.header}>
      <label className={styles.search}>
        <Search size={21} aria-hidden="true" />

        <input
          type="search"
          placeholder="Поиск..."
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          aria-label="Поиск по документам и предметам"
        />
      </label>

      <button className={styles.profile} aria-label="Профиль пользователя Иван">
        <span className={styles.greeting}>Привет, Иван, 👋</span>
        <span className={styles.avatar}>ИИ</span>
      </button>
    </header>
  )
}
