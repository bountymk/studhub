import { supabase } from './supabase'

const API_URL = (
  import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000'
).replace(/\/$/, '')

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request(path: string, init: RequestInit): Promise<Response> {
  const { data } = await supabase.auth.getSession()
  const headers = new Headers(init.headers)
  if (data.session?.access_token)
    headers.set('Authorization', `Bearer ${data.session.access_token}`)
  if (
    init.body &&
    !(init.body instanceof FormData) &&
    !headers.has('Content-Type')
  ) {
    headers.set('Content-Type', 'application/json')
  }
  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers })
  } catch (error) {
    if (init.signal?.aborted) throw error
    throw new ApiError(0, 'Сервер недоступен, попробуйте позже')
  }
  if (response.status === 401) {
    await supabase.auth.signOut()
    window.location.assign('/auth')
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    const message =
      typeof body?.detail === 'string'
        ? body.detail
        : response.status === 422
          ? 'Проверьте введённые данные'
          : `Ошибка сервера (${response.status})`
    throw new ApiError(response.status, message)
  }
  return response
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await request(path, init)
  return response.status === 204
    ? (undefined as T)
    : (response.json() as Promise<T>)
}

export async function apiBlob(path: string): Promise<Blob> {
  return (await request(path, {})).blob()
}

export interface Me {
  user_id: string
  email: string | null
}

export const getMe = (signal?: AbortSignal) => api<Me>('/auth/me', { signal })
