import { useEffect, useId, useRef, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Trash2, TriangleAlert, X } from 'lucide-react'
import { toast } from '@/shared/ui/toasts'
import {
  deleteMaterial,
  materialFormat,
  type MaterialDto,
} from '@/shared/api/materials'
import { Button } from '@/shared/ui/Button'
import styles from './DeleteMaterialDialog.module.scss'

interface DeleteMaterialDialogProps {
  material: MaterialDto
  subject?: string
  size?: string
  additions?: number
  onClose: () => void
  onDeleted: (materialId: string) => Promise<void>
}

const numberLabel = new Intl.NumberFormat('ru-RU')

export function DeleteMaterialDialog({
  material,
  subject,
  size,
  additions,
  onClose,
  onDeleted,
}: DeleteMaterialDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const labelId = useId()
  const descriptionId = useId()
  const mutation = useMutation({
    mutationFn: deleteMaterial,
    onSuccess: (_, materialId) => onDeleted(materialId),
    onError: (error) => {
      toast.error('Не удалось удалить материал', { description: error.message })
    },
  })

  const format = materialFormat(material.file_type)
  const metadata = [
    material.authors && `Автор: ${material.authors}`,
    subject && `Раздел: ${subject}`,
    size,
  ]
    .filter(Boolean)
    .join(' · ')

  useEffect(() => {
    const dialog = dialogRef.current
    const trigger = document.activeElement
    dialog?.showModal()
    cancelRef.current?.focus()
    return () => {
      dialog?.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) {
        trigger.focus({ preventScroll: true })
      }
    }
  }, [])

  function close() {
    if (!mutation.isPending) onClose()
  }

  function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!mutation.isPending) mutation.mutate(material.id)
  }

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      role="alertdialog"
      aria-labelledby={labelId}
      aria-describedby={descriptionId}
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
        onSubmit={confirm}
        aria-busy={mutation.isPending}
      >
        <header className={styles.header}>
          <span className={styles.icon}>
            <Trash2 size={21} aria-hidden="true" />
          </span>
          <div>
            <h2 id={labelId}>Удалить материал?</h2>
            <p id={descriptionId}>
              Исходный файл будет удалён без возможности восстановления.
            </p>
          </div>
          <button
            className={styles.close}
            type="button"
            aria-label="Закрыть подтверждение удаления"
            disabled={mutation.isPending}
            onClick={close}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className={styles.material}>
          <span className={styles.format} data-format={format}>
            {format}
          </span>
          <div>
            <strong>{material.title}</strong>
            {metadata && <p>{metadata}</p>}
          </div>
        </div>

        {additions !== 0 && (
          <div className={styles.warning}>
            <strong>
              <TriangleAlert size={19} aria-hidden="true" />
              {additions === undefined
                ? 'Последствия удаления'
                : `Материал добавлен в пространства (${numberLabel.format(additions)})`}
            </strong>
            <ul>
              <li>
                Материал исчезнет из раздела «Мои материалы» и Общего каталога.
              </li>
              <li>
                Все привязки файла будут удалены, включая привязки в
                пространствах других студентов.
              </li>
            </ul>
          </div>
        )}

        {mutation.isError && (
          <p className={styles.error} role="alert">
            {mutation.error.message}
          </p>
        )}
        <footer className={styles.actions}>
          <button
            ref={cancelRef}
            type="button"
            className={styles.cancel}
            onClick={close}
            disabled={mutation.isPending}
          >
            Отмена
          </button>
          <Button
            type="submit"
            variant="secondary"
            className={styles.confirm}
            disabled={mutation.isPending}
          >
            {mutation.isPending ? 'Удаляем…' : 'Удалить материал'}
          </Button>
        </footer>
      </form>
    </dialog>
  )
}
