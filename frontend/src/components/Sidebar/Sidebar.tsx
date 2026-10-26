import { useRef, useState } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { Home, LayoutGrid, Box, Plus } from 'lucide-react'
import { UploadModal } from '@/shared/ui/UploadModal'
import styles from './Sidebar.module.scss'

const navigation = [
  { label: 'Главная', path: '/', icon: Home },
  { label: 'Каталог', path: '/catalog', icon: LayoutGrid },
  { label: 'Пространства', path: '/spaces', icon: Box },
]

export function Sidebar() {
  const navigate = useNavigate()
  const location = useLocation()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false)

  function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return

    const allowedExtensions = /\.(pdf|docx|txt)$/i

    const validFiles = Array.from(files).filter((file) =>
      allowedExtensions.test(file.name)
    )

    if (validFiles.length === 0) {
      window.alert('Выберите файлы PDF, DOCX или TXT.')
      return
    }

    // Берем только первый файл для модалки
    setSelectedFile(validFiles[0])
    setIsUploadModalOpen(true)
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

      <input
        ref={fileInputRef}
        className={styles.fileInput}
        type="file"
        accept=".pdf,.docx,.txt"
        multiple
        onChange={(event) => {
          handleFiles(event.target.files)
          event.target.value = ''
        }}
        aria-label="Выбрать учебные материалы"
      />

      <button
        className={styles.uploadButton}
        onClick={() => fileInputRef.current?.click()}
      >
        <Plus size={21} />
        <span>Загрузить материал</span>
      </button>

      <UploadModal
        isOpen={isUploadModalOpen}
        file={selectedFile}
        onClose={() => setIsUploadModalOpen(false)}
      />
    </aside>
  )
}
