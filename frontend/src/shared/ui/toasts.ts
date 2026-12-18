export const toastDurations = {
  success: 4000,
  error: 8000,
  warning: 6000,
  info: 4000,
} as const

type ToastTone = keyof typeof toastDurations

interface ToastOptions {
  description?: string
  selectableDescription?: boolean
  action?: { label: string; onClick: () => void }
}

interface ToastItem extends ToastOptions {
  id: number
  tone: ToastTone
  title: string
}

let nextId = 0
let items: ToastItem[] = []
const listeners = new Set<() => void>()

function update(nextItems: ToastItem[]) {
  items = nextItems
  listeners.forEach((listener) => listener())
}

function enqueue(tone: ToastTone, title: string, options?: ToastOptions) {
  if (!options?.action) {
    const duplicate = items.find(
      (item) =>
        item.tone === tone &&
        !item.action &&
        item.title === title &&
        item.description === options?.description
    )
    if (duplicate) return duplicate.id
  }

  const id = ++nextId
  update([...items, { ...options, id, tone, title }])
  return id
}

export const toast = {
  success: (title: string, options?: ToastOptions) =>
    enqueue('success', title, options),
  error: (title: string, options?: ToastOptions) =>
    enqueue('error', title, options),
  warning: (title: string, options?: ToastOptions) =>
    enqueue('warning', title, options),
  info: (title: string, options?: ToastOptions) =>
    enqueue('info', title, options),
}

export function notifyMaterialAdded(
  spaceTitle: string,
  materialTitle?: string
) {
  toast.success(`Материал успешно добавлен в пространство «${spaceTitle}»`, {
    description: materialTitle,
  })
}

export function dismissToast(id: number) {
  const remaining = items.filter((item) => item.id !== id)
  if (remaining.length !== items.length) update(remaining)
}

export function subscribeToToasts(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getToasts() {
  return items
}
