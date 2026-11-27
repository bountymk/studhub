export const errorEvent = 'studyhub:error'

export interface Notice {
  title?: string
  message: string
}

export function showError(message: string, title?: string) {
  window.dispatchEvent(
    new CustomEvent<Notice>(errorEvent, { detail: { message, title } })
  )
}
