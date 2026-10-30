import { supabase } from './supabase'

const API_URL = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// FastAPI отдаёт detail строкой (наши ошибки) или списком (ошибки валидации 422)
function errorMessage(status: number, body: unknown): string {
  const detail = (body as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return detail
  if (status === 422) return 'Проверьте введённые данные'
  return `Ошибка сервера (${status})`
}

// запрос к нашему бэкенду: сам подставляет токен Supabase в Authorization
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token

  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    })
  } catch {
    throw new ApiError(0, 'Сервер недоступен, попробуйте позже')
  }

  if (res.status === 401) {
    // токен не принят бэкендом: выходим и отправляем на страницу входа
    await supabase.auth.signOut()
    window.location.assign('/auth')
  }

  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new ApiError(res.status, errorMessage(res.status, body))
  }

  // 204 No Content (удаление, отписка): тела нет
  if (res.status === 204) return undefined as T

  return res.json() as Promise<T>
}

export interface Me {
  user_id: string
  email: string | null
}

export const getMe = () => api<Me>('/auth/me')
