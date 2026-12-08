import { useCallback, useEffect, useState, useRef } from 'react'
import { Modal } from '../Modal'
import { UploadCloud, Trash2, AlertCircle, ChevronDown } from 'lucide-react'
import { ApiError } from '@/shared/api/http'
import {
  getMySpaces,
  getSubjects,
  type SpaceDto,
  type SubjectDto,
} from '@/shared/api/spaces'
import { showError } from '../errorNoticeEvents'
import { toast } from '../toasts'
import {
  addExistingMaterial,
  checkDuplicate,
  getUploadOptions,
  notifyDataChanged,
  type DuplicateResult,
} from '@/shared/api/materials'
import styles from './UploadModal.module.scss'

interface UploadModalProps {
  isOpen: boolean
  onClose: () => void
  defaultSpaceId?: string
  onUpload: (data: {
    file: File
    title: string
    author: string
    description: string
    spaceId: string
  }) => Promise<void>
}

export function UploadModal({
  isOpen,
  onClose,
  onUpload,
  defaultSpaceId = '',
}: UploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const submittingRef = useRef(false)
  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [subjects, setSubjects] = useState<SubjectDto[]>([])
  const [selectedSpaceId, setSelectedSpaceId] = useState('')
  const [spaces, setSpaces] = useState<SpaceDto[]>([])
  const [options, setOptions] = useState<{
    max_size_bytes: number
    allowed_extensions: string[]
  } | null>(null)
  const [duplicate, setDuplicate] = useState<DuplicateResult | null>(null)
  const [checkedFile, setCheckedFile] = useState<File | null>(null)
  const [duplicateAction, setDuplicateAction] = useState<'catalog' | 'upload'>(
    'catalog'
  )
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [previousIsOpen, setPreviousIsOpen] = useState(isOpen)
  const reportError = useCallback((message: string) => {
    setError(message)
    showError(message, 'Ошибка загрузки материала')
  }, [])

  // The sidebar keeps the modal mounted; start each opening with a clean form.
  if (isOpen !== previousIsOpen) {
    setPreviousIsOpen(isOpen)
    if (isOpen) {
      setFile(null)
      setTitle('')
      setAuthor('')
      setSelectedSpaceId(defaultSpaceId)
      setDuplicate(null)
      setCheckedFile(null)
      setDuplicateAction('catalog')
      setError('')
    }
  }
  const checking = file !== null && file !== checkedFile
  const isDuplicate = duplicate?.is_duplicate === true

  useEffect(() => {
    if (!isOpen) return
    let active = true
    Promise.all([getMySpaces(), getUploadOptions(), getSubjects()])
      .then(([own, limits, subjectList]) => {
        if (!active) return
        setSpaces(own)
        setOptions(limits)
        setSubjects(subjectList)
        setSelectedSpaceId(
          own.some((space) => space.id === defaultSpaceId) ? defaultSpaceId : ''
        )
      })
      .catch((reason) => {
        if (active)
          reportError(
            reason instanceof Error
              ? reason.message
              : 'Не удалось загрузить пространства'
          )
      })
    return () => {
      active = false
    }
  }, [isOpen, defaultSpaceId, reportError])

  useEffect(() => {
    if (!file) return
    const controller = new AbortController()
    checkDuplicate(file, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setDuplicate(result)
        if (result.material) {
          setTitle(result.material.title)
          setAuthor(result.material.authors ?? '')
          if (result.is_duplicate) {
            toast.warning('Найден дубликат в Общем каталоге', {
              description:
                'Этот файл уже загружен. Можно использовать готовую версию.',
            })
          }
        }
      })
      .catch((reason) => {
        if (!controller.signal.aborted)
          reportError(
            reason instanceof Error ? reason.message : 'Ошибка проверки дублей'
          )
      })
      .finally(() => {
        if (!controller.signal.aborted) setCheckedFile(file)
      })
    return () => controller.abort()
  }, [file, reportError])

  function selectFile(selected: File | undefined) {
    if (!selected || busy) return
    const extension = selected.name.split('.').pop()?.toLowerCase() ?? ''
    if (!options?.allowed_extensions.includes(extension)) {
      reportError('Выберите файл PDF, DOCX или TXT')
      return
    }
    if (!selected.size) {
      reportError('Выберите непустой файл.')
      return
    }
    if (selected.size > options.max_size_bytes) {
      reportError(
        `Выберите файл размером до ${options.max_size_bytes / 1024 / 1024} МБ.`
      )
      return
    }
    setError('')
    setDuplicate(null)
    setCheckedFile(null)
    setFile(selected)
    setTitle(selected.name.replace(/\.[^/.]+$/, ''))
  }

  async function handleSubmit() {
    if (
      !file ||
      !title.trim() ||
      !selectedSpaceId ||
      checking ||
      !duplicate ||
      submittingRef.current
    )
      return
    submittingRef.current = true
    setBusy(true)
    setError('')
    try {
      if (duplicate.is_duplicate) {
        if (!duplicate.material || duplicateAction !== 'catalog') {
          reportError(
            'Файл с таким содержимым уже есть в каталоге. Выберите другой файл.'
          )
          return
        }
        await addExistingMaterial(selectedSpaceId, duplicate.material.id)
        notifyDataChanged()
        toast.success('Материал добавлен в пространство')
        onClose()
      } else {
        await onUpload({
          file,
          title: title.trim(),
          author: author.trim(),
          description: '',
          spaceId: selectedSpaceId,
        })
      }
    } catch (reason) {
      reportError(
        reason instanceof Error
          ? reason.message
          : 'Не удалось загрузить материал'
      )
      if (reason instanceof ApiError && reason.status === 409) {
        try {
          setDuplicate(await checkDuplicate(file))
        } catch {
          /* Первоначальная ошибка остаётся видимой. */
        }
      }
    } finally {
      submittingRef.current = false
      setBusy(false)
    }
  }

  const destination = spaces.find((space) => space.id === selectedSpaceId)
  const subject = subjects.find((item) => item.id === destination?.subject_id)

  if (!isOpen) return null

  return (
    <Modal
      isOpen={isOpen}
      title="Загрузка материала"
      onClose={busy ? undefined : onClose}
      className={styles.uploadModal}
    >
      <div className={styles.container}>
        {/* Зона Drag & Drop */}
        {!file && (
          <div
            className={styles.dropzone}
            role="button"
            tabIndex={0}
            aria-label="Выбрать файл PDF, DOCX или TXT"
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                fileInputRef.current?.click()
              }
            }}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              selectFile(event.dataTransfer.files[0])
            }}
          >
            <UploadCloud size={48} className={styles.dropzoneIcon} />
            <p className={styles.dropzoneText}>
              Перетащите файл сюда или выберите на компьютере
            </p>
            <p className={styles.dropzoneHint}>
              Поддерживаются PDF, DOCX, TXT (до{' '}
              {(options?.max_size_bytes ?? 20 * 1024 * 1024) / 1024 / 1024} МБ)
            </p>
            <input
              type="file"
              ref={fileInputRef}
              hidden
              accept=".pdf,.docx,.txt"
              disabled={!options || busy}
              onChange={(event) => selectFile(event.target.files?.[0])}
            />
          </div>
        )}

        {/* Выбранный файл */}
        {file && (
          <div className={styles.fileCard}>
            <div
              className={styles.fileIcon}
              style={
                file.name.split('.').pop()?.toLowerCase() === 'docx'
                  ? { background: 'rgb(37 99 235 / 16%)', color: '#60a5fa' }
                  : undefined
              }
            >
              <span>{file.name.split('.').pop()?.toUpperCase()}</span>
            </div>
            <div className={styles.fileInfo}>
              <span className={styles.fileName}>{file.name}</span>
              <span className={styles.fileSize}>
                {(file.size / (1024 * 1024)).toFixed(2)} МБ
              </span>
            </div>
            <div className={styles.fileActions}>
              <div className={styles.statusOk}>✓</div>
              <button
                className={styles.deleteFile}
                onClick={() => {
                  setFile(null)
                  setDuplicate(null)
                  setError('')
                }}
                disabled={busy}
              >
                <Trash2 size={18} />
              </button>
            </div>
          </div>
        )}

        {/* Форма */}
        <div className={styles.formGrid}>
          <div className={styles.inputGroup}>
            <label htmlFor="upload-title">Название материала</label>
            <input
              type="text"
              id="upload-title"
              value={title}
              maxLength={200}
              readOnly={isDuplicate || busy}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="upload-space">Целевое пространство</label>
            <div className={styles.selectContainer}>
              <select
                className={styles.spaceSelect}
                id="upload-space"
                value={selectedSpaceId}
                disabled={busy}
                onChange={(e) => setSelectedSpaceId(e.target.value)}
              >
                <option value="" disabled>
                  {options
                    ? spaces.length
                      ? 'Выберите пространство'
                      : 'Сначала создайте пространство'
                    : 'Загрузка…'}
                </option>
                {spaces.map((space) => (
                  <option key={space.id} value={space.id}>
                    {space.title}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} className={styles.selectArrow} />
            </div>
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="upload-authors">Автор(ы)</label>
            <input
              type="text"
              id="upload-authors"
              value={author}
              maxLength={500}
              readOnly={isDuplicate || busy}
              onChange={(e) => setAuthor(e.target.value)}
            />
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="upload-subject">Предмет</label>
            <input
              type="text"
              placeholder="Определяется по выбранному пространству"
              id="upload-subject"
              value={subject?.name ?? ''}
              readOnly
            />
          </div>
        </div>

        {/* Плашка дубликата */}
        {isDuplicate && (
          <div className={styles.duplicateBlock}>
            <div className={styles.duplicateHeader}>
              <AlertCircle size={20} className={styles.alertIcon} />
              <p>
                Такой материал уже есть в каталоге.
                {duplicate.material && (
                  <>
                    <br />«{duplicate.material.title}»<br />
                    Автор(ы): {duplicate.material.authors ?? '—'}
                  </>
                )}
              </p>
            </div>
            <div className={styles.duplicateActions}>
              <label className={styles.radioLabel}>
                <input
                  type="radio"
                  name="dup"
                  disabled={!duplicate.material || busy}
                  checked={duplicateAction === 'catalog'}
                  onChange={() => setDuplicateAction('catalog')}
                />
                Использовать из каталога
              </label>
              <label className={styles.radioLabel}>
                <input
                  type="radio"
                  name="dup"
                  disabled
                  title="Для новой версии измените содержимое файла"
                  checked={duplicateAction === 'upload'}
                  onChange={() => setDuplicateAction('upload')}
                />
                Всё равно загрузить мою версию
              </label>
            </div>
          </div>
        )}

        {(error || checking) && (
          <div className={styles.duplicateBlock} role="status">
            <div className={styles.duplicateHeader}>
              <AlertCircle size={20} />
              <p>{error || 'Проверка файла на дубли…'}</p>
            </div>
          </div>
        )}

        {/* Кнопки */}
        <div className={styles.footer}>
          <button
            className={styles.cancelButton}
            onClick={onClose}
            disabled={busy}
          >
            Отмена
          </button>
          <button
            className={styles.submitButton}
            disabled={
              !file ||
              !title.trim() ||
              !selectedSpaceId ||
              busy ||
              checking ||
              !duplicate ||
              (isDuplicate && !duplicate.material)
            }
            onClick={handleSubmit}
          >
            {busy
              ? 'Сохранение…'
              : isDuplicate
                ? 'Добавить в пространство'
                : 'Загрузить материал'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
