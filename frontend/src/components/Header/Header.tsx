import { useEffect, useState } from 'react'
import { getMe } from '@/shared/api/http'
import { Search } from 'lucide-react'
import styles from './Header.module.scss'

interface HeaderProps {
  search: string
  onSearchChange: (value: string) => void
  showGreeting?: boolean
}

let cachedUserName: string | null = null
let userNameRequest: Promise<string> | null = null

function getSavedUserName(): string | null {
  try {
    const value = localStorage.getItem('userName')?.trim()

    if (
      !value ||
      value === 'Пользователь' ||
      value === 'ИИ' ||
      value === 'undefined' ||
      value === 'null'
    ) {
      return null
    }

    return value
  } catch {
    return null
  }
}

function getInitialUserName(): string {
  const saved = getSavedUserName()

  if (saved) {
    cachedUserName = saved
    return saved
  }

  return cachedUserName ?? 'Пользователь'
}

function loadUserName(): Promise<string> {
  if (cachedUserName) {
    return Promise.resolve(cachedUserName)
  }

  if (userNameRequest) {
    return userNameRequest
  }

  userNameRequest = getMe()
    .then((user) => {
      const saved = getSavedUserName()

      const resolvedName =
        saved ||
        user.email?.split('@')[0]?.trim() ||
        user.user_id.slice(0, 8) ||
        'Пользователь'

      cachedUserName = resolvedName

      if (!saved) {
        try {
          localStorage.setItem('userName', resolvedName)
        } catch {
          // Отсутствие доступа к localStorage не мешает работе шапки.
        }
      }

      return resolvedName
    })
    .catch(() => {
      const saved = getSavedUserName()
      const fallback = saved || cachedUserName || 'Пользователь'

      cachedUserName = fallback

      return fallback
    })

  return userNameRequest
}

function getInitials(name: string): string {
  const parts = name
    .replace(/[._-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)

  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }

  return name.slice(0, 2).toUpperCase()
}

export function Header({
  search,
  onSearchChange,
  showGreeting = true,
}: HeaderProps) {
  const [userName, setUserName] = useState(getInitialUserName)

  useEffect(() => {
    if (!showGreeting || userName !== 'Пользователь') {
      return
    }

    let active = true

    loadUserName().then((name) => {
      if (active) {
        setUserName(name)
      }
    })

    return () => {
      active = false
    }
  }, [showGreeting, userName])

  const initials = getInitials(userName)

  return (
    <header className={styles.header}>
      <label className={styles.search}>
        <Search size={21} aria-hidden="true" />

        <input
          type="search"
          placeholder="Поиск..."
          value={search}
          onChange={(event) =>
            onSearchChange(event.target.value)
          }
          aria-label="Поиск по документам и предметам"
        />
      </label>

      <button
        type="button"
        className={styles.profile}
        aria-label={
          showGreeting
            ? `Профиль пользователя ${userName}`
            : 'ИИ'
        }
      >
        {showGreeting && (
          <span className={styles.greeting}>
            Привет, {userName}
          </span>
        )}

        <span className={styles.avatar}>
          {showGreeting ? initials : 'ИИ'}
        </span>
      </button>
    </header>
  )
}