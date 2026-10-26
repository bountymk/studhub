import { useState } from 'react'
import { Modal } from '../Modal'
import { Button } from '../Button'
import styles from './UploadModal.module.scss'

interface UploadModalProps {
  isOpen: boolean
  file: File | null
  onClose: () => void
}

export function UploadModal({ isOpen, file, onClose }: UploadModalProps) {
  const [progress, setProgress] = useState(0)
  const [isSuccess, setIsSuccess] = useState(false)

  const handleClose = () => {
    onClose()
    const input = document.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement
    if (input) input.value = ''
  }

  const handleUpload = () => {
    setProgress(0)
    setIsSuccess(false)

    let currentProgress = 0
    const interval = setInterval(() => {
      currentProgress += 10
      setProgress(currentProgress)

      if (currentProgress >= 100) {
        clearInterval(interval)
        setIsSuccess(true)
        setTimeout(() => {
          handleClose()
        }, 1500)
      }
    }, 150)
  }

  if (!isOpen || !file) return null

  return (
    <Modal
      isOpen={isOpen}
      title="Загрузка файла"
      onClose={isSuccess ? undefined : handleClose}
    >
      <div className={styles.form}>
        <div className={styles.fileInfo}>
          <strong>Файл:</strong> {file.name}
        </div>

        {!isSuccess ? (
          <>
            <div className={styles.progressBar}>
              <div
                className={styles.progressFill}
                style={{ width: `${progress}%` }}
              />
            </div>
            <Button onClick={handleUpload} size="lg" fullWidth>
              Начать загрузку
            </Button>
          </>
        ) : (
          <p className={styles.success}>Файл успешно загружен!</p>
        )}
      </div>
    </Modal>
  )
}
