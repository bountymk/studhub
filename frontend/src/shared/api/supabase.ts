import { createClient } from '@supabase/supabase-js'
import { API_URL } from './baseUrl'

const storageKey = 'studyhub-auth-session'
const feedbackKey = 'studyhub-auth-feedback'
type AuthFeedback = 'signed-out' | 'signed-out-locally' | 'password-changed'

export const supabase = createClient(
  new URL(API_URL, window.location.origin).href,
  'studyhub-auth-gateway',
  { auth: { storageKey } }
)

export async function signOutToAuth(
  destination: '/auth' | '/auth?password=changed' = '/auth'
) {
  let localOnly = true
  try {
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    localOnly = Boolean(error)
  } finally {
    try {
      for (const key of [
        storageKey,
        `${storageKey}-code-verifier`,
        `${storageKey}-user`,
        'userName',
      ]) {
        window.localStorage.removeItem(key)
      }
    } finally {
      try {
        const feedback: AuthFeedback =
          destination === '/auth?password=changed'
            ? 'password-changed'
            : localOnly
              ? 'signed-out-locally'
              : 'signed-out'
        sessionStorage.setItem(feedbackKey, feedback)
      } catch {
        // The redirect still works when browser storage is unavailable.
      }
      window.location.replace(destination)
    }
  }
}

export function takeAuthFeedback() {
  try {
    const feedback = sessionStorage.getItem(feedbackKey)
    sessionStorage.removeItem(feedbackKey)
    return feedback
  } catch {
    return null
  }
}
