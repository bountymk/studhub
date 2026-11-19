
import { useEffect, useState } from 'react'
import {
  useNavigate,
  useLocation,
  useParams,
} from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  Home,
  LayoutGrid,
  Box,
  Plus,
} from 'lucide-react'
import { toast } from 'sonner'

import { UploadModal } from '@/shared/ui/UploadModal'

import {
  DATA_CHANGED_EVENT,
  notifyDataChanged,
  uploadMaterial,
} from '@/shared/api/materials'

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

export function Sidebar() {
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()

  // ID открытого пространства из маршрута /spaces/:id
  const { id: currentSpaceId } = useParams<{ id: string }>()

  const [isUploadModalOpen, setIsUploadModalOpen] =
    useState(false)

  // Обновляем материалы при любом успешном добавлении,
  // загрузке или прикреплении файла.
  useEffect(() => {
    const handleDataChanged = () => {
      void Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['space-materials'],
        }),

        queryClient.invalidateQueries({
          queryKey: ['space-attach-catalog'],
        }),
      ])
    }

    window.addEventListener(
      DATA_CHANGED_EVENT,
      handleDataChanged,
    )

    return () => {
      window.removeEventListener(
        DATA_CHANGED_EVENT,
        handleDataChanged,
      )
    }
  }, [queryClient])

  // Загрузка нового материала.
  const handleUpload = async (
    data: Parameters<typeof uploadMaterial>[0],
  ) => {
    try {
      await uploadMaterial(data)

      // Сообщаем остальным страницам об изменении данных.
      // Sidebar и другие компоненты обновят свои списки.
      notifyDataChanged()

      setIsUploadModalOpen(false)

      toast.success(
        `Материал «${data.title}» успешно загружен`,
      )
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Не удалось загрузить материал',
      )

      throw error
    }
  }

  // Определяем активный пункт навигации.
  function isActive(path: string) {
    if (path === '/') {
      return location.pathname === '/'
    }

    if (path === '/spaces') {
      return (
        location.pathname === '/spaces' ||
        location.pathname.startsWith('/spaces/')
      )
    }

    return location.pathname === path
  }

  return (
    <aside className={styles.sidebar}>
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
      <nav
        className={styles.navigation}
        aria-label="Основная навигация"
      >
        {navigation.map(
          ({ label, path, icon: Icon }) => {
            const active = isActive(path)

            return (
              <button
                key={label}
                type="button"
                className={`${styles.navItem} ${active ? styles.active : ''
                  }`}
                onClick={() => navigate(path)}
                aria-current={
                  active ? 'page' : undefined
                }
              >
                <Icon
                  size={22}
                  strokeWidth={1.7}
                />

                <span>{label}</span>
              </button>
            )
          },
        )}
      </nav>

      {/* Кнопка загрузки всегда внизу меню */}
      <button
        type="button"
        className={styles.uploadButton}
        onClick={() => setIsUploadModalOpen(true)}
      >
        <Plus size={21} />

        <span>Загрузить материал</span>
      </button>

      {/* Модальное окно загрузки */}
      <UploadModal
        isOpen={isUploadModalOpen}
        onClose={() =>
          setIsUploadModalOpen(false)
        }
        onUpload={handleUpload}
        defaultSpaceId={
          currentSpaceId ??
          new URLSearchParams(
            location.search,
          ).get('space_id') ??
          ''
        }
      />
    </aside>
  )
}
