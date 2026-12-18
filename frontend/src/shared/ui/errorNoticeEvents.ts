import { useEffect } from 'react'
import { toast } from './toasts'

export function showError(message: string, title?: string) {
  toast.error(title ?? 'Ошибка', { description: message })
}

export function useErrorToast(
  error: Error | string | null | undefined,
  title: string
) {
  useEffect(() => {
    if (error)
      showError(typeof error === 'string' ? error : error.message, title)
  }, [error, title])
}

export function showMaterialAccessError(status: 403 | 404) {
  showError(
    'Файл может быть приватным или удалённым.',
    `Нет доступа к материалу (${status})`
  )
}
