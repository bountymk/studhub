import { useCallback, useEffect, useState, useRef, useId } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Modal } from '../Modal'
import {
  ArrowUp,
  Check,
  Trash2,
  AlertCircle,
  TriangleAlert,
  ChevronDown,
} from 'lucide-react'
import { ApiError } from '@/shared/api/http'
import type { SpaceDto, SubjectDto } from '@/shared/api/spaces'
import { useSession } from '@/shared/auth/useSession'
import {
  ownSpacesQueryOptions,
  subjectsQuery,
  uploadOptionsQuery,
} from '@/shared/workspaceQueries'
import { showError } from '../errorNoticeEvents'
import { subjectLook } from '@/shared/subjects'
import { VisibilitySwitch } from '@/shared/ui/VisibilitySwitch'
import { notifyMaterialAdded, toast } from '../toasts'
import {
  addExistingMaterial,
  checkDuplicate,
  MAX_BATCH_FILES,
  materialFormat,
  notifyDataChanged,
  uploadMaterial,
  uploadMaterials,
  type DuplicateResult,
} from '@/shared/api/materials'
import styles from './UploadModal.module.scss'

interface UploadModalProps {
  isOpen?: boolean
  onClose: () => void
  defaultSpaceId?: string
}

const fileTitle = (file: File) => file.name.trim()
const defaultTitle = 'Имя файла'
const defaultAuthor = 'Не указан'
const fileExtension = (file: File) =>
  file.name.split('.').pop()?.toLowerCase() ?? ''

async function findConflictingFiles(files: File[]) {
  const sameSize = files.filter((file, index) =>
    files.some(
      (other, otherIndex) => otherIndex !== index && other.size === file.size
    )
  )
  const hashes = await Promise.allSettled(
    sameSize.map(async (file) => ({
      name: file.name,
      hash: new Uint8Array(
        await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
      ).join(','),
    }))
  )
  const namesByHash = new Map<string, string[]>()
  for (const result of hashes) {
    if (result.status !== 'fulfilled') continue
    const { hash, name } = result.value
    const names = namesByHash.get(hash) ?? []
    names.push(name)
    namesByHash.set(hash, names)
  }
  const repeatedNames = Array.from(namesByHash.values())
    .filter((names) => names.length > 1)
    .flat()
  if (repeatedNames.length) return [...new Set(repeatedNames)]

  const checked = await Promise.allSettled(
    files.map(async (file) => ({
      name: file.name,
      duplicate: (await checkDuplicate(file)).is_duplicate,
    }))
  )
  return [
    ...new Set(
      checked.flatMap((result) =>
        result.status === 'fulfilled' && result.value.duplicate
          ? [result.value.name]
          : []
      )
    ),
  ]
}

export function UploadModal({
  isOpen = true,
  onClose,
  defaultSpaceId = '',
}: UploadModalProps) {
  const { session } = useSession()
  const userId = session?.user.id
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const replaceOnPick = useRef(false)
  const submittingRef = useRef(false)
  const duplicateChoiceName = useId()
  const [files, setFiles] = useState<File[]>([])
  const [subjects, setSubjects] = useState<SubjectDto[]>([])
  const [selectedSpaceId, setSelectedSpaceId] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [visibility, setVisibility] = useState<boolean>()
  const [spaces, setSpaces] = useState<SpaceDto[]>([])
  const [options, setOptions] = useState<{
    max_size_bytes: number
    allowed_extensions: string[]
  } | null>(null)
  const [duplicate, setDuplicate] = useState<DuplicateResult | null>(null)
  const [useOwnVersion, setUseOwnVersion] = useState(false)
  const [checkedFile, setCheckedFile] = useState<File | null>(null)
  const [duplicateRetry, setDuplicateRetry] = useState(0)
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
      setFiles([])
      setSelectedSpaceId(defaultSpaceId)
      setSubjectId('')
      setVisibility(undefined)
      setDuplicate(null)
      setUseOwnVersion(false)
      setCheckedFile(null)
      setError('')
    }
  }
  const file = files.length === 1 ? files[0] : null
  const isBatch = files.length > 1
  const checking = file !== null && file !== checkedFile
  const isDuplicate = duplicate?.is_duplicate === true

  useEffect(() => {
    if (!userId || !isOpen) return
    let active = true
    Promise.all([
      queryClient.fetchQuery(ownSpacesQueryOptions(userId)),
      queryClient.fetchQuery(uploadOptionsQuery),
      queryClient.fetchQuery(subjectsQuery),
    ])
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
  }, [defaultSpaceId, reportError, queryClient, userId, isOpen])

  useEffect(() => {
    if (!file || !isOpen) return
    const controller = new AbortController()
    checkDuplicate(file, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setDuplicate(result)
      })
      .catch((reason) => {
        if (controller.signal.aborted) return
        const message =
          reason instanceof Error ? reason.message : 'Ошибка проверки дублей'
        setError(message)
        toast.error('Не удалось проверить файл на дубли', {
          description: message,
          action: {
            label: 'Повторить',
            onClick: () => {
              if (controller.signal.aborted) return
              setError('')
              setDuplicate(null)
              setCheckedFile(null)
              setDuplicateRetry((current) => current + 1)
            },
          },
        })
      })
      .finally(() => {
        if (!controller.signal.aborted) setCheckedFile(file)
      })
    return () => controller.abort()
  }, [file, isOpen, userId, duplicateRetry])

  function updateFiles(next: File[]) {
    setError('')
    setDuplicate(null)
    setUseOwnVersion(false)
    setCheckedFile(null)
    setFiles(next)
  }

  function openFilePicker(replace = false) {
    const input = fileInputRef.current
    if (!input || input.disabled) return
    replaceOnPick.current = replace
    input.multiple = !replace
    input.click()
  }

  function selectFiles(selected: FileList | null, replace = false) {
    if (!selected?.length || busy || !options) return
    const next = replace
      ? Array.from(selected)
      : [...files, ...Array.from(selected)]
    if (next.length > MAX_BATCH_FILES) {
      toast.warning(`За раз можно загрузить до ${MAX_BATCH_FILES} файлов`)
      return
    }
    for (const item of next) {
      if (!options.allowed_extensions.includes(fileExtension(item))) {
        toast.warning('Поддерживаются только PDF, DOCX и TXT', {
          description: item.name,
        })
        return
      }
      if (!item.size || item.size > options.max_size_bytes) {
        toast.warning(
          `Размер файла должен быть больше 0 и не превышать ${options.max_size_bytes / 1024 / 1024} МБ`,
          { description: item.name }
        )
        return
      }
      if (
        next.length > 1 &&
        (!item.name.replace(/\.[^/.]+$/, '').trim() ||
          Array.from(fileTitle(item)).length > 200)
      ) {
        toast.warning('Название файла должно содержать от 1 до 200 символов', {
          description: item.name,
        })
        return
      }
    }
    updateFiles(next)
  }

  const destination = spaces.find((space) => space.id === selectedSpaceId)
  const isPublic = visibility ?? destination?.is_public ?? false
  const selectedSubjectId =
    (isDuplicate && !useOwnVersion
      ? duplicate.material?.subject_id
      : undefined) ||
    subjectId ||
    destination?.subject_id ||
    ''
  const spaceSubject = subjects.find(
    (item) => item.id === destination?.subject_id
  )
  const { icon: SpaceIcon, theme: spaceTheme } = subjectLook(spaceSubject?.name)
  const canSubmit = Boolean(
    destination &&
    !busy &&
    (isBatch ||
      (file && duplicate && !checking && (!isDuplicate || duplicate.material)))
  )

  async function handleSubmit() {
    if (isDuplicate && useOwnVersion) {
      openFilePicker(true)
      return
    }
    if (!destination || !canSubmit || submittingRef.current) return
    submittingRef.current = true
    setBusy(true)
    setError('')
    try {
      if (isBatch) {
        const uploaded = await uploadMaterials(
          selectedSpaceId,
          files,
          visibility,
          subjectId || undefined
        )
        toast.success('Файлы загружены', {
          description: `В пространство «${destination.title}» добавлено файлов: ${uploaded.length}`,
        })
      } else if (duplicate?.is_duplicate && duplicate.material) {
        await addExistingMaterial(selectedSpaceId, duplicate.material.id)
        notifyMaterialAdded(destination.title)
      } else if (file) {
        const title =
          Array.from(fileTitle(file), (character) => {
            const code = character.charCodeAt(0)
            return code < 32 || code === 127 ? ' ' : character
          })
            .slice(0, 200)
            .join('')
            .trim() || defaultTitle
        await uploadMaterial({
          file,
          title,
          author: defaultAuthor,
          description: '',
          spaceId: selectedSpaceId,
          isPublic: visibility,
          subjectId: subjectId || undefined,
        })
        notifyMaterialAdded(destination.title, title)
      }
      notifyDataChanged()
      onClose()
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409) {
        const names = file ? [file.name] : await findConflictingFiles(files)
        const quotedNames = names.map((name) => `«${name}»`).join(', ')
        const message =
          names.length > 0
            ? `${names.length === 1 ? 'Дубликат файла' : 'Дубликаты файлов'} ${quotedNames}. ${reason.message}`
            : 'Сервер сообщил о дубликате. Не удалось определить имя совпадающего файла.'
        setError(message)
        toast.warning(file ? 'Файл не добавлен' : 'Файлы не загружены', {
          description: message,
        })
      } else {
        reportError(
          reason instanceof Error
            ? reason.message
            : 'Не удалось загрузить материал'
        )
      }
      if (file && reason instanceof ApiError && reason.status === 409) {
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

  return (
    <Modal
      isOpen={isOpen}
      title="Загрузка материала"
      showClose
      overlayClassName={styles.uploadOverlay}
      headerActions={
        <VisibilitySwitch
          isPublic={isPublic}
          onChange={setVisibility}
          label="Публичность загружаемых файлов"
          disabled={!destination || busy || isDuplicate}
        />
      }
      onClose={busy ? undefined : onClose}
      className={styles.uploadModal}
    >
      <div className={styles.container}>
        {/* Зона Drag & Drop */}
        <div
          className={styles.dropzone}
          role="button"
          tabIndex={0}
          aria-label="Выбрать файлы PDF, DOCX или TXT"
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              openFilePicker()
            }
          }}
          onClick={() => openFilePicker()}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault()
            selectFiles(event.dataTransfer.files)
          }}
        >
          <span className={styles.dropzoneIcon} aria-hidden="true">
            <ArrowUp size={24} strokeWidth={1.5} />
          </span>
          <p className={styles.dropzoneText}>
            Перетащите файл сюда или выберите на компьютере
          </p>
          {options && (
            <p className={styles.dropzoneHint}>
              Поддерживаются PDF, DOCX, TXT (до{' '}
              {options.max_size_bytes / 1024 / 1024} МБ)
            </p>
          )}
        </div>
        <input
          type="file"
          multiple
          ref={fileInputRef}
          hidden
          accept=".pdf,.docx,.txt"
          disabled={!options || busy}
          onChange={(event) => {
            selectFiles(event.currentTarget.files, replaceOnPick.current)
            event.currentTarget.value = ''
            event.currentTarget.multiple = true
            replaceOnPick.current = false
          }}
        />

        {files.length > 0 && (
          <ul className={styles.fileList} aria-label="Выбранные файлы">
            {files.map((item, index) => (
              <li
                className={styles.fileCard}
                key={`${item.name}-${item.lastModified}-${index}`}
              >
                <div
                  className={styles.fileIcon}
                  data-format={fileExtension(item)}
                >
                  {materialFormat(fileExtension(item))}
                </div>
                <div className={styles.fileInfo}>
                  <span className={styles.fileName} title={item.name}>
                    {item.name}
                  </span>
                  <span className={styles.fileSize}>
                    {(item.size / (1024 * 1024)).toFixed(2)} МБ
                  </span>
                </div>
                <div className={styles.fileActions}>
                  {(isBatch || (item === checkedFile && duplicate)) && (
                    <Check
                      size={18}
                      className={styles.fileReady}
                      aria-hidden="true"
                    />
                  )}
                  <button
                    type="button"
                    className={styles.deleteFile}
                    aria-label={`Убрать файл ${item.name}`}
                    onClick={() =>
                      updateFiles(
                        files.filter((_, fileIndex) => fileIndex !== index)
                      )
                    }
                    disabled={busy}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {/* Форма */}
        <div className={styles.formGrid}>
          <div className={styles.inputGroup}>
            <label htmlFor="upload-space">Целевое пространство</label>
            <div className={styles.selectContainer}>
              {destination && (
                <span
                  className={styles.selectedSpaceIcon}
                  data-subject={spaceTheme}
                >
                  <SpaceIcon size={16} aria-hidden="true" />
                </span>
              )}
              <select
                className={styles.spaceSelect}
                id="upload-space"
                data-subject={destination ? spaceTheme : undefined}
                data-with-icon={Boolean(destination)}
                value={selectedSpaceId}
                disabled={busy}
                onChange={(e) => {
                  setSelectedSpaceId(e.target.value)
                  setSubjectId('')
                }}
              >
                <option value="" disabled>
                  {options
                    ? spaces.length
                      ? 'Выберите пространство'
                      : 'Сначала создайте пространство'
                    : 'Загрузка…'}
                </option>
                {spaces.map((space) => (
                  <option
                    key={space.id}
                    value={space.id}
                    data-subject={
                      subjectLook(
                        subjects.find(
                          (subject) => subject.id === space.subject_id
                        )?.name
                      ).theme
                    }
                  >
                    {space.title}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} className={styles.selectArrow} />
            </div>
          </div>

          <div className={styles.inputGroup}>
            <label htmlFor="upload-subject">Предмет / Раздел</label>
            <div className={styles.selectContainer}>
              <select
                id="upload-subject"
                className={styles.spaceSelect}
                value={selectedSubjectId}
                disabled={busy || (isDuplicate && !useOwnVersion)}
                onChange={(event) => setSubjectId(event.target.value)}
              >
                <option value="" disabled>
                  Выберите предмет
                </option>
                {subjects.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={16}
                className={styles.selectArrow}
                aria-hidden="true"
              />
            </div>
          </div>
        </div>

        {/* Плашка дубликата */}
        {isDuplicate && (
          <div className={styles.duplicateBlock}>
            <div className={styles.duplicateHeader}>
              <TriangleAlert
                size={20}
                className={styles.alertIcon}
                aria-hidden="true"
              />
              <p>
                <span className={styles.duplicateTitle}>
                  Такой материал уже есть в каталоге:
                </span>
                {duplicate.material && (
                  <span>
                    «{duplicate.material.title?.trim() || defaultTitle}» (Автор:{' '}
                    {duplicate.material.authors?.trim() || defaultAuthor})
                  </span>
                )}
              </p>
            </div>
            <div
              className={styles.duplicateActions}
              role="group"
              aria-label="Действие с дубликатом"
            >
              <label className={styles.radioLabel}>
                <input
                  type="radio"
                  name={duplicateChoiceName}
                  disabled={!duplicate.material || busy}
                  checked={Boolean(duplicate.material) && !useOwnVersion}
                  onChange={() => setUseOwnVersion(false)}
                />
                Использовать из каталога
              </label>
              <label className={styles.radioLabel}>
                <input
                  type="radio"
                  name={duplicateChoiceName}
                  disabled={busy}
                  checked={useOwnVersion}
                  onChange={() => setUseOwnVersion(true)}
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
            disabled={!canSubmit && !(isDuplicate && useOwnVersion && !busy)}
            onClick={handleSubmit}
          >
            {busy
              ? 'Сохранение…'
              : isBatch
                ? `Загрузить файлы (${files.length})`
                : 'Загрузить материал'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
