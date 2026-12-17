import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { ChevronDown, Lock, LockOpen, X } from 'lucide-react'
import {
  materialFormat,
  updateMaterial,
  type MaterialDto,
  type MaterialUpdateDto,
} from '@/shared/api/materials'
import type { SpaceDto, SubjectDto } from '@/shared/api/spaces'
import { Button } from '@/shared/ui/Button'
import { toast } from '@/shared/ui/toasts'
import styles from './EditMaterialDialog.module.scss'

interface EditMaterialDialogProps {
  material: MaterialDto
  subjects: SubjectDto[]
  originalSpace: SpaceDto | undefined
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
  originalSpace,
  date,
  size,
  onClose,
  onSaved,
}: EditMaterialDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const formId = useId()
  const [title, setTitle] = useState(material.title)
  const [authors, setAuthors] = useState(material.authors ?? 'Не указан')
  const [subjectId, setSubjectId] = useState(material.subject_id)
  const [titleError, setTitleError] = useState<string>()
  const [subjectError, setSubjectError] = useState<string>()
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
  const authorChanged = authors.trim() !== (material.authors ?? 'Не указан')
  const hasChanges = titleChanged || subjectChanged || authorChanged
  const hasCurrentSubject = subjects.some(
    (subject) => subject.id === material.subject_id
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
    setTitleError(nameError)
    setSubjectError(categoryError)
    if (nameError || categoryError) {
      if (nameError) titleRef.current?.focus()
      return
    }

    const changes: MaterialUpdateDto = {}
    if (titleChanged) changes.title = trimmedTitle
    if (authorChanged) changes.authors = authors.trim()
    if (subjectChanged) changes.subject_id = subjectId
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
            {originalSpace && (
              <span className={styles.visibility}>
                {originalSpace.is_public ? (
                  <LockOpen size={15} aria-hidden="true" />
                ) : (
                  <Lock size={15} aria-hidden="true" />
                )}
                {originalSpace.is_public ? 'Публичный' : 'Приватный'}
              </span>
            )}
            <button
              type="button"
              className={styles.close}
              aria-label="Закрыть редактирование"
              onClick={close}
              disabled={mutation.isPending}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div className={styles.fields}>
          <div className={styles.field}>
            <label htmlFor={formId + '-title'}>Название материала</label>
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
          <label className={styles.field}>
            Пространство материала
            <input value={originalSpace?.title ?? '—'} readOnly />
          </label>
          <label className={styles.field}>
            Автор(ы) / преподаватель
            <input
              value={authors}
              maxLength={500}
              onChange={(event) => setAuthors(event.target.value)}
            />
          </label>
          <div className={styles.field}>
            <label htmlFor={formId + '-subject'}>Предмет / раздел</label>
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
          В этом окне можно изменить название, автора и предмет.
        </p>

        <div className={styles.fileDetails}>
          <span>Файл документа</span>
          <div className={styles.file}>
            <span className={styles.format} data-format={format}>
              {format}
            </span>
            <div>
              <strong>{material.title}</strong>
              {fileMetadata && <small>{fileMetadata}</small>}
            </div>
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
