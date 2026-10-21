import { useEffect, useState, type FormEvent } from 'react'
import {
  Atom,
  Calculator,
  Monitor,
  Dna,
  Languages,
  LockKeyhole,
  LockKeyholeOpen,
  X,
  ChevronDown,
} from 'lucide-react'
import styles from './CreateSpace.module.scss'

export type SpaceVisibility = 'private' | 'public'

export interface CreateSpaceData {
  name: string
  subject: string
  visibility: SpaceVisibility
}

interface CreateSpaceProps {
  isOpen: boolean
  onClose: () => void
  onCreate: (data: CreateSpaceData) => void
}

const subjectOptions = [
  { value: 'Физика', Icon: Atom },
  { value: 'Математика', Icon: Calculator },
  { value: 'Компьютерные науки', Icon: Monitor },
  { value: 'Биология', Icon: Dna },
  { value: 'Английский язык', Icon: Languages },
]

export function CreateSpace({ isOpen, onClose, onCreate }: CreateSpaceProps) {
  const [name, setName] = useState('')
  const [subject, setSubject] = useState('Физика')
  const [visibility, setVisibility] = useState<SpaceVisibility>('private')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!isOpen) return

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, onClose])

  if (!isOpen) return null

  const selectedSubject = subjectOptions.find(
    (option) => option.value === subject
  )

  const SubjectIcon = selectedSubject?.Icon ?? Atom

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedName = name.trim()

    if (!trimmedName) {
      setError('Введите название пространства')
      return
    }

    onCreate({
      name: trimmedName,
      subject,
      visibility,
    })

    onClose()
  }

  function handleBackdropMouseDown(event: React.MouseEvent<HTMLDivElement>) {
    if (event.target === event.currentTarget) {
      onClose()
    }
  }

  return (
    <div className={styles.overlay} onMouseDown={handleBackdropMouseDown}>
      <section
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-space-title"
      >
        <header className={styles.header}>
          <h2 id="create-space-title">Создание пространства</h2>

          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Закрыть окно"
          >
            <X size={19} />
          </button>
        </header>

        <form onSubmit={handleSubmit}>
          <div className={styles.formGroup}>
            <label htmlFor="space-name" className={styles.label}>
              Название пространства
            </label>

            <input
              id="space-name"
              className={`${styles.nameInput} ${
                error ? styles.inputError : ''
              }`}
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value)

                if (error) {
                  setError('')
                }
              }}
              placeholder="Введите название"
              maxLength={80}
              autoFocus
              aria-invalid={Boolean(error)}
              aria-describedby={error ? 'space-name-error' : undefined}
            />

            {error && (
              <span id="space-name-error" className={styles.error} role="alert">
                {error}
              </span>
            )}
          </div>

          <div className={styles.formGroup}>
            <label htmlFor="space-subject" className={styles.label}>
              Тег предмета
            </label>

            <div className={styles.selectWrapper}>
              <span className={styles.subjectIcon}>
                <SubjectIcon size={17} />
              </span>

              <select
                id="space-subject"
                className={styles.subjectSelect}
                value={subject}
                onChange={(event) => {
                  setSubject(event.target.value)
                }}
              >
                {subjectOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.value}
                  </option>
                ))}
              </select>

              <ChevronDown
                className={styles.selectArrow}
                size={16}
                aria-hidden="true"
              />
            </div>
          </div>

          <div className={styles.visibilityOptions}>
            <button
              type="button"
              className={`${styles.visibilityCard} ${
                visibility === 'private' ? styles.selected : ''
              }`}
              aria-pressed={visibility === 'private'}
              onClick={() => setVisibility('private')}
            >
              <div className={styles.cardHeader}>
                <span className={styles.lockBox}>
                  <LockKeyhole size={19} />
                </span>

                <span className={styles.cardTitle}>Приватное</span>

                <span className={styles.radio}>
                  {visibility === 'private' && (
                    <span className={styles.radioDot} />
                  )}
                </span>
              </div>

              <p className={styles.description}>
                Пространство видно только вам; никто не может скопировать
                материалы, выжимки и тесты
              </p>
            </button>

            <button
              type="button"
              className={`${styles.visibilityCard} ${
                visibility === 'public' ? styles.selected : ''
              }`}
              aria-pressed={visibility === 'public'}
              onClick={() => setVisibility('public')}
            >
              <div className={styles.cardHeader}>
                <span className={styles.lockBox}>
                  <LockKeyholeOpen size={19} />
                </span>

                <span className={styles.cardTitle}>Публичное</span>

                <span className={styles.radio}>
                  {visibility === 'public' && (
                    <span className={styles.radioDot} />
                  )}
                </span>
              </div>

              <p className={styles.description}>
                Доступно для поиска и копирования другим студентам
              </p>
            </button>
          </div>

          <footer className={styles.footer}>
            <button
              type="button"
              className={styles.cancelButton}
              onClick={onClose}
            >
              Отмена
            </button>

            <button type="submit" className={styles.createButton}>
              Создать пространство
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
}
