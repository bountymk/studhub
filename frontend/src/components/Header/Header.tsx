import { useEffect, useState } from 'react'
import { getMe } from '@/shared/api/http'
import { Search } from 'lucide-react'
import styles from './Header.module.scss'

interface HeaderProps {
  search: string
  onSearchChange: (value: string) => void
}

export function Header({ search, onSearchChange }: HeaderProps) {
  const [userName, setUserName] = useState(
    () => localStorage.getItem('userName') || 'Пользователь'
  )
  useEffect(() => {
    const controller = new AbortController()
    getMe(controller.signal)
      .then((user) => {
        if (!controller.signal.aborted)
          setUserName(
            localStorage.getItem('userName') ||
              user.email?.split('@')[0] ||
              user.user_id.slice(0, 8)
          )
      })
      .catch(() => {
        /* Ошибки запросов отображаются на текущей странице. */
      })
    return () => controller.abort()
  }, [])

  // Берем первые две буквы для аватара (например, "Иван" -> "ИВ")
  const initials = userName.substring(0, 2).toUpperCase()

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

      <button
        className={styles.profile}
        aria-label={`Профиль пользователя ${userName}`}
      >
        <span className={styles.greeting}>Привет, {userName} </span>
        <span className={styles.avatar}>{initials}</span>
      </button>
    </header>
  )
}
