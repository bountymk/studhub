import { useRef } from 'react'
import {
  Home,
  LayoutGrid,
  Box,
  ChartNoAxesColumnIncreasing,
  Plus,
} from 'lucide-react'
import styles from './Sidebar.module.scss'

const navigation = [
  { label: 'Главная', icon: Home },
  { label: 'Каталог', icon: LayoutGrid },
  { label: 'Пространства', icon: Box },
  { label: 'Прогресс', icon: ChartNoAxesColumnIncreasing },
]

interface SidebarProps {
  activePage: string
  onNavigate: (page: string) => void
}

export function Sidebar({ activePage, onNavigate }: SidebarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)

  function handleFiles(files: FileList | null) {
    if (!files) return

    const allowedExtensions = /\.(pdf|docx|txt)$/i

    const validFiles = Array.from(files).filter((file) =>
      allowedExtensions.test(file.name)
    )

    if (validFiles.length === 0) {
      window.alert('Выберите файлы PDF, DOCX или TXT.')
      return
    }

    // Здесь можно вызвать API загрузки файлов.
    console.log('Выбраны файлы:', validFiles)
  }

  return (
    <aside className={styles.sidebar}>
      <button
        className={styles.logo}
        onClick={() => onNavigate('Главная')}
        aria-label="STUDHUB — главная"
      >
        <span>STUD</span>
        <span>HUB</span>
      </button>

      <nav className={styles.navigation} aria-label="Основная навигация">
        {navigation.map(({ label, icon: Icon }) => (
          <button
            key={label}
            className={`${styles.navItem} ${
              activePage === label ? styles.active : ''
            }`}
            onClick={() => onNavigate(label)}
            aria-current={activePage === label ? 'page' : undefined}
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
    </aside>
  )
}
