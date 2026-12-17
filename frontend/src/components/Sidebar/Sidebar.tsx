import { Suspense, useState } from 'react'
import { useNavigate, useLocation, useParams } from 'react-router-dom'
import { Home, LayoutGrid, Box, Plus } from 'lucide-react'

import { UploadModal } from '@/shared/ui/lazyDialogs'

import styles from './Sidebar.module.scss'

const navigation = [
  {
    label: 'Главная',
    path: '/',
    icon: Home,
  },
  {
    label: 'Каталог',
    path: '/catalog',
    icon: LayoutGrid,
  },
  {
    label: 'Пространства',
    path: '/spaces',
    icon: Box,
  },
]

export function Sidebar({
  showUpload = true,
  onUpload,
}: {
  showUpload?: boolean
  onUpload?: () => void
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const isDashboard = location.pathname === '/'

  // ID открытого пространства из маршрута /spaces/:id
  const { id: currentSpaceId } = useParams<{ id: string }>()

  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false)

  // Определяем активный пункт навигации.
  function isActive(path: string) {
    if (path === '/') {
      return location.pathname === '/'
    }

    if (path === '/spaces') {
      return (
        location.pathname === '/spaces' ||
        location.pathname.startsWith('/spaces/') ||
        location.pathname.startsWith('/tests/') ||
        location.pathname.startsWith('/test-attempts/')
      )
    }

    return location.pathname === path
  }

  return (
    <aside className={styles.sidebar} data-dashboard={isDashboard || undefined}>
      {/* Логотип */}
      <button
        type="button"
        className={styles.logo}
        onClick={() => navigate('/')}
        aria-label="STUDHUB — главная"
      >
        <span>STUD</span>
        <span>HUB</span>
      </button>

      {/* Навигация */}
      <nav className={styles.navigation} aria-label="Основная навигация">
        {navigation.map(({ label, path, icon: Icon }) => {
          const active = isActive(path)

          return (
            <button
              key={label}
              type="button"
              className={`${styles.navItem} ${active ? styles.active : ''}`}
              onClick={() => navigate(path)}
              aria-current={active ? 'page' : undefined}
            >
              <Icon
                size={isDashboard ? 18 : 22}
                strokeWidth={isDashboard ? 2 : 1.7}
                aria-hidden="true"
              />

              <span>{label}</span>
            </button>
          )
        })}
      </nav>

      {/* Кнопка загрузки всегда внизу меню */}
      {showUpload && (
        <button
          type="button"
          className={styles.uploadButton}
          onClick={onUpload ?? (() => setIsUploadModalOpen(true))}
        >
          <Plus
            size={isDashboard ? 12 : 21}
            strokeWidth={isDashboard ? 3 : 2}
            aria-hidden="true"
          />

          <span>Загрузить материал</span>
        </button>
      )}

      {/* Модальное окно загрузки */}
      {isUploadModalOpen && (
        <Suspense fallback={null}>
          <UploadModal
            onClose={() => setIsUploadModalOpen(false)}
            defaultSpaceId={
              currentSpaceId ??
              new URLSearchParams(location.search).get('space_id') ??
              ''
            }
          />
        </Suspense>
      )}
    </aside>
  )
}
