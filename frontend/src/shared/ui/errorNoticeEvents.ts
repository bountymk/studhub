import { toast } from './toasts'

export function showError(message: string, title?: string) {
  toast.error(title ?? 'Ошибка', { description: message })
}
