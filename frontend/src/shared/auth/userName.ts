import type { User } from '@supabase/supabase-js'

const storageKey = (userId: string) => `studyhub:user-name:${userId}`

function validName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const name = value.trim()
  return name && !['Пользователь', 'ИИ', 'undefined', 'null'].includes(name)
    ? name
    : null
}

export function getUserName(user: User | null | undefined): string {
  if (!user) return 'Пользователь'
  try {
    const saved = validName(localStorage.getItem(storageKey(user.id)))
    if (saved) return saved
  } catch {
    // The session still identifies the user when storage is unavailable.
  }
  return (
    validName(user.user_metadata?.display_name) ??
    validName(user.user_metadata?.full_name) ??
    validName(user.user_metadata?.name) ??
    validName(user.email?.split('@')[0]) ??
    user.id.slice(0, 8)
  )
}

export function saveUserName(userId: string, value: string) {
  const name = validName(value)
  if (!name) return
  try {
    localStorage.setItem(storageKey(userId), name)
  } catch {
    // A blocked localStorage must not prevent entering the application.
  }
}
