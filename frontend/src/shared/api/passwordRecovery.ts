import type { Session } from '@supabase/supabase-js'
import { api, ApiError } from './http'
import { supabase } from './supabase'

export const resetPasswordPath = '/auth/reset-password'
const recoverySessionKey = 'studyhub-recovery-session'
const invalidLink = 'Ссылка уже использована или срок её действия истёк.'
const missingLink = 'Откройте ссылку из письма или запросите новое письмо.'
const verificationUnavailable =
  'Не удалось связаться с сервисом восстановления. Попробуйте позже.'

type Recovery = { userId: string } | { error: string }

function sessionId(session: Session) {
  try {
    // Supabase keeps session_id stable when it refreshes the access token.
    const payload = session.access_token
      .split('.')[1]
      .replace(/-/g, '+')
      .replace(/_/g, '/')
    const claims = JSON.parse(atob(payload))
    return typeof claims.session_id === 'string' ? claims.session_id : null
  } catch {
    return null
  }
}

function rememberSession(session: Session): Recovery {
  const id = sessionId(session)
  if (id) sessionStorage.setItem(recoverySessionKey, id)
  return { userId: session.user.id }
}

function isRecoveryPage(pathname: string) {
  return pathname === resetPasswordPath || pathname === `${resetPasswordPath}/`
}

function clearCallbackUrl() {
  const { pathname, href, origin } = window.location
  if (isRecoveryPage(pathname) && href !== `${origin}${resetPasswordPath}`) {
    window.history.replaceState(window.history.state, '', resetPasswordPath)
  }
}

async function readRecovery(): Promise<Recovery> {
  if (!isRecoveryPage(window.location.pathname)) return { error: missingLink }

  const fragment = new URLSearchParams(window.location.hash.slice(1))
  const query = new URLSearchParams(window.location.search)
  const parameter = (name: string) => query.get(name) ?? fragment.get(name)
  const errorCode = parameter('error_code')
  const expectsRecovery =
    parameter('type') === 'recovery' && Boolean(parameter('access_token'))

  if (!expectsRecovery) {
    const { error } = await supabase.auth.initialize()
    clearCallbackUrl()
    if (error || errorCode || parameter('error')) {
      sessionStorage.removeItem(recoverySessionKey)
      return {
        error:
          errorCode === 'otp_expired'
            ? invalidLink
            : 'Сервис не подтвердил ссылку восстановления.',
      }
    }
    if (parameter('token_hash') || parameter('code')) {
      sessionStorage.removeItem(recoverySessionKey)
      return { error: 'Ссылка из письма не передала сессию восстановления.' }
    }
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const rememberedId = sessionStorage.getItem(recoverySessionKey)
    if (session && rememberedId && sessionId(session) === rememberedId) {
      return { userId: session.user.id }
    }
    return { error: missingLink }
  }

  sessionStorage.removeItem(recoverySessionKey)
  return new Promise((resolve) => {
    // Register before Supabase finishes processing the incoming link.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        subscription.unsubscribe()
        resolve(session ? rememberSession(session) : { error: invalidLink })
      }
    })

    function fail(message: string) {
      subscription.unsubscribe()
      resolve({ error: message })
    }

    void supabase.auth.initialize().then(
      ({ error }) => {
        clearCallbackUrl()
        if (error)
          fail(
            error.name === 'AuthRetryableFetchError'
              ? verificationUnavailable
              : invalidLink
          )
      },
      () => {
        clearCallbackUrl()
        fail(verificationUnavailable)
      }
    )
  })
}

export const recovery = readRecovery().catch((): Recovery => ({
  error: verificationUnavailable,
}))

export function requestPasswordReset(email: string) {
  return api<{ message: string }>('/auth/password/reset-request', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export async function confirmPasswordReset(
  userId: string,
  password: string,
  confirmPassword: string
) {
  const { data, error } = await supabase.auth.getSession()
  if (error || data.session?.user.id !== userId) {
    sessionStorage.removeItem(recoverySessionKey)
    throw new ApiError(401, invalidLink)
  }

  try {
    await api<{ message: string }>(
      '/auth/password/reset-confirm',
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({
          new_password: password,
          confirm_password: confirmPassword,
        }),
      },
      { redirectOnUnauthorized: false }
    )
  } catch (error) {
    if (error instanceof ApiError && error.status === 401)
      sessionStorage.removeItem(recoverySessionKey)
    throw error
  }
  sessionStorage.removeItem(recoverySessionKey)
}
