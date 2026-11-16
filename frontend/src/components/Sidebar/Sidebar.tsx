import { useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Home, LayoutGrid, Box, Plus } from 'lucide-react'
import { UploadModal } from '@/shared/ui/UploadModal'
import { notifyDataChanged, uploadMaterial } from '@/shared/api/materials'
import styles from './Sidebar.module.scss'

const navigation = [
  { label: 'Главная', path: '/', icon: Home },
  { label: 'Каталог', path: '/catalog', icon: LayoutGrid },
  { label: 'Пространства', path: '/spaces', icon: Box },
]

export function Sidebar() {
  const navigate = useNavigate()
  const location = useLocation()

  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false)

  const handleUpload = async (data: Parameters<typeof uploadMaterial>[0]) => {
    await uploadMaterial(data)
    notifyDataChanged()
    setIsUploadModalOpen(false)
    window.alert(`Материал «${data.title}» загружен в пространство`)
  }

  return (
    <aside className={styles.sidebar}>
      <button
        className={styles.logo}
        onClick={() => navigate('/')}
        aria-label="STUDHUB — главная"
      >
        <span>STUD</span>
        <span>HUB</span>
      </button>

      <nav className={styles.navigation} aria-label="Основная навигация">
        {navigation.map(({ label, path, icon: Icon }) => (
          <button
            key={label}
            className={`${styles.navItem} ${
              location.pathname === path ? styles.active : ''
            }`}
            onClick={() => navigate(path)}
            aria-current={location.pathname === path ? 'page' : undefined}
          >
            <Icon size={22} strokeWidth={1.7} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <button
        className={styles.uploadButton}
        onClick={() => setIsUploadModalOpen(true)}
      >
        <Plus size={21} />
        <span>Загрузить материал</span>
      </button>

      <UploadModal
        key={String(isUploadModalOpen)}
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        onUpload={handleUpload}
        defaultSpaceId={
          new URLSearchParams(location.search).get('space_id') ?? ''
        }
      />
    </aside>
  )
}
