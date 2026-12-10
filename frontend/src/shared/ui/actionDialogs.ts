import type { ReactNode } from 'react'

interface ConfirmationDetails {
  danger?: boolean
  details?: ReactNode
  confirmDisabled?: boolean
  dashboard?: boolean
}

interface DialogOptions extends ConfirmationDetails {
  title: string
  description?: string
  confirmLabel: string
  initialValue?: string
}

interface ActionDialog extends DialogOptions {
  id: number
  resolve: (value: string | null) => void
}

let nextId = 0
let current: ActionDialog | null = null
const listeners = new Set<() => void>()

export const getActionDialog = () => current

export function subscribeToActionDialog(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function showActionDialog(options: DialogOptions) {
  return new Promise<string | null>((resolve) => {
    current?.resolve(null)
    current = { ...options, id: ++nextId, resolve }
    listeners.forEach((listener) => listener())
  })
}

export function finishActionDialog(id: number, value: string | null) {
  if (current?.id !== id) return
  const { resolve } = current
  current = null
  listeners.forEach((listener) => listener())
  resolve(value)
}

export async function confirmAction(
  title: string,
  description?: string,
  confirmLabel = 'Подтвердить',
  options?: ConfirmationDetails
) {
  return (
    (await showActionDialog({
      title,
      description,
      confirmLabel,
      ...options,
    })) !== null
  )
}

export function promptSpaceName(initialValue: string, dashboard = false) {
  return showActionDialog({
    title: 'Переименовать пространство',
    confirmLabel: 'Сохранить',
    initialValue,
    dashboard,
  })
}
