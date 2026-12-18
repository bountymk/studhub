import { supabase } from './supabase'
import { API_URL } from './baseUrl'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

interface ApiOptions {
  redirectOnUnauthorized?: boolean
}

async function request(
  path: string,
  init: RequestInit,
  { redirectOnUnauthorized = true }: ApiOptions = {}
): Promise<Response> {
  const headers = new Headers(init.headers)
  if (!headers.has('Authorization')) {
    const { data } = await supabase.auth.getSession()
    if (data.session?.access_token)
      headers.set('Authorization', `Bearer ${data.session.access_token}`)
  }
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
  if (
    response.status === 401 &&
    redirectOnUnauthorized &&
    !init.signal?.aborted
  ) {
    const { data } = await supabase.auth.getSession()
    const currentToken = data.session?.access_token
    const currentAuthorization = currentToken ? `Bearer ${currentToken}` : null
    // A response from a previous account or token must not invalidate a newer session.
    if (
      headers.get('Authorization') === currentAuthorization &&
      !init.signal?.aborted
    ) {
      if (currentToken) await supabase.auth.signOut({ scope: 'local' })
      const { data: afterSignOut } = await supabase.auth.getSession()
      if (!afterSignOut.session) window.location.assign('/auth')
    }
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

export async function api<T>(
  path: string,
  init: RequestInit = {},
  options?: ApiOptions
): Promise<T> {
  const response = await request(path, init, options)
  return response.status === 204
    ? (undefined as T)
    : (response.json() as Promise<T>)
}

export async function apiBlob(
  path: string,
  init: RequestInit = {}
): Promise<Blob> {
  return (await request(path, init)).blob()
}

export const apiResponse = (path: string, init: RequestInit = {}) =>
  request(path, init)

export interface Me {
  user_id: string
  email: string | null
}

export const getMe = (signal?: AbortSignal) => api<Me>('/auth/me', { signal })
