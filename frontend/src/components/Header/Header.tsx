import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { signOutToAuth } from '@/shared/api/supabase'
import { getMe } from '@/shared/api/http'
import { LogOut, Search } from 'lucide-react'
import styles from './Header.module.scss'

interface HeaderProps {
  search: string
  onSearchChange: (value: string) => void
  showGreeting?: boolean
  searchPlaceholder?: string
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
    .finally(() => {
      userNameRequest = null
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

  return (parts[0] || 'П').slice(0, 2).toUpperCase()
}

export function Header({
  search,
  onSearchChange,
  showGreeting = true,
  searchPlaceholder = 'Поиск...',
}: HeaderProps) {
  return (
    <header
      className={styles.header}
      data-catalog-search={searchPlaceholder !== 'Поиск...' || undefined}
    >
      <label className={styles.search}>
        <Search size={21} aria-hidden="true" />
        <input
          type="search"
          placeholder={searchPlaceholder}
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          aria-label="Поиск по документам и предметам"
        />
      </label>
      <ProfileButton showGreeting={showGreeting} showMaterialsLink />
    </header>
  )
}

export function ProfileButton({
  showGreeting = false,
  showMaterialsLink = false,
}: {
  showGreeting?: boolean
  showMaterialsLink?: boolean
}) {
  const [userName, setUserName] = useState(getInitialUserName)
  const [isOpen, setIsOpen] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)

  useEffect(() => {
    let active = true

    loadUserName().then((name) => {
      if (active) {
        setUserName(name)
      }
    })

    return () => {
      active = false
    }
  }, [])

  const initials = getInitials(userName)

  return (
    <div
      className={styles.profileMenu}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsOpen(false)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && isOpen) {
          setIsOpen(false)
          event.currentTarget.querySelector('button')?.focus()
        }
      }}
    >
      <button
        type="button"
        className={styles.profile}
        aria-label={`Профиль пользователя ${userName}`}
        aria-expanded={isOpen}
        onClick={() => setIsOpen((value) => !value)}
      >
        {showGreeting && (
          <span className={styles.greeting}>Привет, {userName}</span>
        )}

        <span className={styles.avatar}>{initials}</span>
      </button>
      {isOpen && (
        <div className={styles.profileDropdown}>
          {showMaterialsLink && (
            <Link
              className={styles.profileLink}
              to="/my-materials"
              onClick={() => setIsOpen(false)}
            >
              Мои материалы
            </Link>
          )}
          <button
            type="button"
            className={styles.profileLink}
            disabled={isSigningOut}
            onClick={() => {
              setIsSigningOut(true)
              void signOutToAuth().catch(() => undefined)
            }}
          >
            <LogOut size={16} aria-hidden="true" /> Выйти из аккаунта
          </button>
        </div>
      )}
    </div>
  )
}
