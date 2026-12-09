import { useEffect, useState, type FormEvent } from 'react'
import { LockKeyhole, LockKeyholeOpen, X, ChevronDown } from 'lucide-react'
import type { SpaceCreateDto, SubjectDto } from '@/shared/api/spaces'
import { subjectLook } from '@/shared/subjects'
import { toast } from '@/shared/ui/toasts'
import styles from './CreateSpace.module.scss'

export type SpaceVisibility = 'private' | 'public'

interface CreateSpaceProps {
  isOpen: boolean
  subjects: SubjectDto[]
  onClose: () => void
  onCreate: (data: SpaceCreateDto) => Promise<void>
}

export function CreateSpace({
  isOpen,
  subjects,
  onClose,
  onCreate,
}: CreateSpaceProps) {
  const [name, setName] = useState('')
  // id выбранного предмета; пока ничего не выбрано, берём первый из GET /subjects
  const [subjectId, setSubjectId] = useState('')
  const [visibility, setVisibility] = useState<SpaceVisibility>('private')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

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

  const subject = subjectId || subjects[0]?.id || ''
  const selectedSubject = subjects.find((option) => option.id === subject)
  const SubjectIcon = subjectLook(selectedSubject?.name).icon

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    const trimmedName = name.trim()

    if (!trimmedName) {
      setError('Введите название пространства')
      return
    }
    if (!subject) {
      setError('Список предметов не загрузился, попробуйте позже')
      return
    }

    setSubmitting(true)
    try {
      await onCreate({
        title: trimmedName,
        subject_id: subject,
        is_public: visibility === 'public',
      })
      onClose()
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Попробуйте ещё раз'
      setError(message)
      toast.error('Не удалось создать пространство', { description: message })
      setSubmitting(false)
    }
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
            aria-label="Закрыть"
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
              className={`${styles.nameInput} ${error ? styles.inputError : ''}`}
              type="text"
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                if (error) setError('')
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

            <div className={styles.subjectRow}>
              <div className={styles.selectWrapper}>
                <span className={styles.subjectIcon}>
                  <SubjectIcon size={17} />
                </span>
                <select
                  id="space-subject"
                  className={styles.subjectSelect}
                  value={subject}
                  onChange={(event) => setSubjectId(event.target.value)}
                >
                  {subjects.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className={styles.selectArrow}
                  size={16}
                  aria-hidden="true"
                />
              </div>

              <div className={styles.toggleWrapper}>
                <LockKeyhole
                  size={18}
                  className={
                    visibility === 'private'
                      ? styles.lockActive
                      : styles.lockInactive
                  }
                />

                <button
                  type="button"
                  className={`${styles.toggle} ${visibility === 'private' ? styles.togglePrivate : styles.togglePublic}`}
                  onClick={() =>
                    setVisibility((v) =>
                      v === 'private' ? 'public' : 'private'
                    )
                  }
                  aria-label="Переключить видимость"
                >
                  <span className={styles.toggleThumb} />
                </button>

                <LockKeyholeOpen
                  size={18}
                  className={
                    visibility === 'public'
                      ? styles.lockActive
                      : styles.lockInactive
                  }
                />
              </div>
            </div>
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
