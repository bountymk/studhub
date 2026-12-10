import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { signOutToAuth } from '@/shared/api/supabase'
import { getMe } from '@/shared/api/http'
import { Folder, LogOut, Search } from 'lucide-react'
import { useSession } from '@/shared/auth/useSession'
import { useOwnMaterials } from '@/shared/useOwnMaterials'
import { SignOutDialog } from './SignOutDialog'
import styles from './Header.module.scss'

interface HeaderProps {
  search: string
  onSearchChange: (value: string) => void
  showGreeting?: boolean
  searchPlaceholder?: string
  materialsCount?: number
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
  showGreeting = false,
  searchPlaceholder = 'Поиск...',
  materialsCount,
}: HeaderProps) {
  return (
    <header
      className={styles.header}
      data-greeting={showGreeting || undefined}
      data-catalog-search={
        (!showGreeting && searchPlaceholder !== 'Поиск...') || undefined
      }
    >
      <label className={styles.search}>
        <Search size={showGreeting ? 18 : 21} aria-hidden="true" />
        <input
          type="search"
          placeholder={searchPlaceholder}
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          aria-label="Поиск по документам и предметам"
        />
      </label>
      <ProfileButton
        showGreeting={showGreeting}
        showMaterialsLink
        materialsCount={materialsCount}
      />
    </header>
  )
}

export function ProfileButton({
  showGreeting = false,
  showMaterialsLink = false,
  materialsCount,
}: {
  showGreeting?: boolean
  showMaterialsLink?: boolean
  materialsCount?: number
}) {
  const { session } = useSession()
  const [userName, setUserName] = useState(getInitialUserName)
  const [isOpen, setIsOpen] = useState(false)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [isSignOutOpen, setIsSignOutOpen] = useState(false)
  const ownMaterials = useOwnMaterials(
    session?.user.id,
    isOpen && showMaterialsLink && materialsCount === undefined
  )
  const count = materialsCount ?? ownMaterials.data?.length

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
          <span className={styles.greeting}>
            Привет, {userName.split(/\s+/)[0]}{' '}
            <span aria-hidden="true">👋</span>
          </span>
        )}

        <span className={styles.avatar}>{initials}</span>
      </button>
      {isOpen && (
        <div className={styles.profileDropdown}>
          <div className={styles.profileIdentity}>
            <span className={styles.avatar} aria-hidden="true">
              {initials}
            </span>
            <div>
              <strong>{userName}</strong>
              {session?.user.email && <small>{session.user.email}</small>}
            </div>
          </div>
          {showMaterialsLink && (
            <Link
              className={`${styles.profileLink} ${styles.materialsLink}`}
              to="/my-materials"
              onClick={() => setIsOpen(false)}
            >
              <Folder size={17} aria-hidden="true" /> Мои материалы
              {count !== undefined && (
                <span className={styles.materialsCount}>{count}</span>
              )}
            </Link>
          )}
          <button
            type="button"
            className={`${styles.profileLink} ${styles.signOut}`}
            disabled={isSigningOut}
            onClick={() => setIsSignOutOpen(true)}
          >
            <LogOut size={16} aria-hidden="true" /> Выйти из аккаунта
          </button>
        </div>
      )}
      {isSignOutOpen && (
        <SignOutDialog
          isSigningOut={isSigningOut}
          onClose={() => setIsSignOutOpen(false)}
          onConfirm={() => {
            if (isSigningOut) return
            setIsSigningOut(true)
            void signOutToAuth().catch(() => undefined)
          }}
        />
      )}
    </div>
  )
}
