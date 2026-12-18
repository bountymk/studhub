import { DialogCloseButton } from '@/shared/ui/Modal/DialogCloseButton'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ChevronDown } from 'lucide-react'
import {
  materialFormat,
  updateMaterial,
  type MaterialDto,
  type MaterialUpdateDto,
} from '@/shared/api/materials'
import type { SpaceDto, SubjectDto } from '@/shared/api/spaces'
import { Button } from '@/shared/ui/Button'
import { toast } from '@/shared/ui/toasts'
import { subjectLook } from '@/shared/subjects'
import { VisibilitySwitch } from '@/shared/ui/VisibilitySwitch'
import styles from './EditMaterialDialog.module.scss'

interface EditMaterialDialogProps {
  material: MaterialDto
  subjects: SubjectDto[]
  spaces: SpaceDto[]
  date: string
  size?: string
  onClose: () => void
  onSaved: (material: MaterialDto) => Promise<void>
}

function validateTitle(title: string): string | undefined {
  if (!title) return 'Введите название материала'

  const characters = Array.from(title)
  if (characters.length > 200)
    return 'Название должно содержать не более 200 символов'
  if (
    characters.some((character) => {
      const code = character.charCodeAt(0)
      return code < 32 || code === 127
    })
  )
    return 'Уберите из названия управляющие символы'
}

export function EditMaterialDialog({
  material,
  subjects,
  spaces,
  date,
  size,
  onClose,
  onSaved,
}: EditMaterialDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const formId = useId()
  const [title, setTitle] = useState(material.title)
  const [authors, setAuthors] = useState(material.authors ?? '')
  const [subjectId, setSubjectId] = useState(material.subject_id)
  const [spaceId, setSpaceId] = useState(material.space_id ?? '')
  const [isPublic, setIsPublic] = useState(material.is_public)
  const [titleError, setTitleError] = useState<string>()
  const [subjectError, setSubjectError] = useState<string>()
  const [spaceError, setSpaceError] = useState<string>()
  const mutation = useMutation({
    mutationFn: (changes: MaterialUpdateDto) =>
      updateMaterial(material.id, changes),
    onSuccess: onSaved,
    onError: (error) => {
      toast.error('Не удалось сохранить изменения', {
        description: error.message,
      })
    },
  })

  const titleChanged = title.trim() !== material.title.trim()
  const subjectChanged = subjectId !== material.subject_id
  const authorsChanged = authors.trim() !== (material.authors ?? '').trim()
  const visibilityChanged = isPublic !== material.is_public
  const spaceChanged = spaceId !== (material.space_id ?? '')
  const hasChanges =
    titleChanged ||
    subjectChanged ||
    authorsChanged ||
    visibilityChanged ||
    spaceChanged
  const hasCurrentSubject = subjects.some(
    (subject) => subject.id === material.subject_id
  )
  const selectedSpace = spaces.find((space) => space.id === spaceId)
  const { icon: SpaceIcon, theme: spaceTheme } = subjectLook(
    subjects.find((subject) => subject.id === selectedSpace?.subject_id)?.name
  )
  const format = materialFormat(material.file_type)
  const fileMetadata = [
    size,
    material.page_count != null ? material.page_count + ' стр.' : undefined,
  ]
    .filter(Boolean)
    .join(' · ')

  useEffect(() => {
    const dialog = dialogRef.current
    const previousFocus = document.activeElement
    dialog?.showModal()
    titleRef.current?.focus()
    return () => {
      dialog?.close()
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus({ preventScroll: true })
      }
    }
  }, [])

  function close() {
    if (!mutation.isPending) onClose()
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!hasChanges || mutation.isPending) return

    const trimmedTitle = title.trim()
    const nameError = titleChanged ? validateTitle(trimmedTitle) : undefined
    const categoryError =
      subjectChanged && !subjects.some((subject) => subject.id === subjectId)
        ? 'Выберите предмет из списка'
        : undefined
    const destinationError =
      spaceChanged && !selectedSpace ? 'Выберите своё пространство' : undefined
    setTitleError(nameError)
    setSubjectError(categoryError)
    setSpaceError(destinationError)
    if (nameError || categoryError || destinationError) {
      if (nameError) titleRef.current?.focus()
      return
    }

    const changes: MaterialUpdateDto = {}
    if (titleChanged) changes.title = trimmedTitle
    if (subjectChanged) changes.subject_id = subjectId
    if (spaceChanged) changes.space_id = spaceId
    if (authorsChanged) changes.authors = authors.trim()
    if (visibilityChanged) changes.is_public = isPublic
    mutation.mutate(changes)
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-labelledby={formId + '-heading'}
      aria-describedby={formId + '-hint'}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close()
      }}
    >
      <form
        className={styles.panel}
        noValidate
        onSubmit={handleSubmit}
        aria-busy={mutation.isPending}
      >
        <header className={styles.header}>
          <div>
            <h2 id={formId + '-heading'}>Редактирование материала</h2>
            <p>Добавлен: {date}</p>
          </div>
          <div className={styles.headerActions}>
            <VisibilitySwitch
              isPublic={isPublic}
              onChange={setIsPublic}
              label="Публичность материала"
              disabled={mutation.isPending}
            />
            <DialogCloseButton
              aria-label="Закрыть редактирование"
              onClick={close}
              disabled={mutation.isPending}
            />
          </div>
        </header>

        <div className={styles.fields}>
          <div className={styles.field}>
            <label className={styles.required} htmlFor={formId + '-title'}>
              Название материала
            </label>
            <input
              ref={titleRef}
              id={formId + '-title'}
              value={title}
              required
              disabled={mutation.isPending}
              aria-invalid={Boolean(titleError)}
              aria-describedby={
                titleError ? formId + '-title-error' : undefined
              }
              onChange={(event) => {
                setTitle(event.target.value)
                setTitleError(undefined)
                if (mutation.isError) mutation.reset()
              }}
            />
            {titleError && (
              <p
                className={styles.error}
                role="alert"
                id={formId + '-title-error'}
              >
                {titleError}
              </p>
            )}
          </div>
          <div className={styles.field}>
            <label className={styles.required} htmlFor={formId + '-space'}>
              Целевое пространство
            </label>
            <div className={styles.select}>
              {selectedSpace && (
                <span className={styles.subjectIcon} data-subject={spaceTheme}>
                  <SpaceIcon size={16} aria-hidden="true" />
                </span>
              )}
              <select
                id={formId + '-space'}
                value={spaceId}
                data-subject={selectedSpace ? spaceTheme : undefined}
                data-with-icon={selectedSpace ? true : undefined}
                required
                disabled={mutation.isPending || spaces.length === 0}
                aria-invalid={Boolean(spaceError)}
                aria-describedby={
                  spaceError ? formId + '-space-error' : undefined
                }
                onChange={(event) => {
                  setSpaceId(event.target.value)
                  setSpaceError(undefined)
                  if (mutation.isError) mutation.reset()
                }}
              >
                {!selectedSpace && (
                  <option value={spaceId} disabled>
                    Выберите пространство
                  </option>
                )}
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
              <ChevronDown size={16} aria-hidden="true" />
            </div>
            {spaceError && (
              <p
                className={styles.error}
                role="alert"
                id={formId + '-space-error'}
              >
                {spaceError}
              </p>
            )}
          </div>
          <label className={styles.field}>
            Автор(ы) / преподаватель
            <input
              value={authors}
              placeholder="Не указан"
              maxLength={500}
              disabled={mutation.isPending}
              onChange={(event) => {
                setAuthors(event.target.value)
                if (mutation.isError) mutation.reset()
              }}
            />
          </label>
          <div className={styles.field}>
            <label className={styles.required} htmlFor={formId + '-subject'}>
              Предмет / раздел
            </label>
            <div className={styles.select}>
              <select
                id={formId + '-subject'}
                value={subjectId}
                required
                disabled={mutation.isPending}
                aria-invalid={Boolean(subjectError)}
                aria-describedby={
                  subjectError ? formId + '-subject-error' : undefined
                }
                onChange={(event) => {
                  setSubjectId(event.target.value)
                  setSubjectError(undefined)
                  if (mutation.isError) mutation.reset()
                }}
              >
                {!hasCurrentSubject && (
                  <option value={material.subject_id}>Текущий предмет</option>
                )}
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </select>
              <ChevronDown size={16} aria-hidden="true" />
            </div>
            {subjectError && (
              <p
                className={styles.error}
                role="alert"
                id={formId + '-subject-error'}
              >
                {subjectError}
              </p>
            )}
          </div>
        </div>
        <p className={styles.hint} id={formId + '-hint'}>
          Можно изменить название, автора, предмет и видимость файла.
        </p>

        <div className={styles.fileDetails}>
          <span>Файл документа</span>
          <div className={styles.file}>
            <span className={styles.format} data-format={format}>
              {format}
            </span>
            <div className={styles.fileInfo}>
              <strong>{material.title}</strong>
              {fileMetadata && <small>{fileMetadata}</small>}
            </div>
            <button
              type="button"
              className={styles.replaceFile}
              disabled
              title="Замена исходного файла пока недоступна"
            >
              Заменить файл
            </button>
          </div>
        </div>

        {mutation.isError && (
          <p role="alert" className={styles.error}>
            {mutation.error.message}
          </p>
        )}
        <footer className={styles.actions}>
          <Button
            type="button"
            variant="ghost"
            onClick={close}
            disabled={mutation.isPending}
          >
            Отмена
          </Button>
          <Button
            type="submit"
            className={styles.save}
            disabled={!hasChanges || mutation.isPending}
          >
            {mutation.isPending ? 'Сохраняем…' : 'Сохранить'}
          </Button>
        </footer>
      </form>
    </dialog>
  )
}
