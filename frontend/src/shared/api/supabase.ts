import { createClient } from '@supabase/supabase-js'
import { API_URL } from './baseUrl'

const storageKey = 'studyhub-auth-session'

export const supabase = createClient(
  new URL(API_URL, window.location.origin).href,
  'studyhub-auth-gateway',
  { auth: { storageKey } }
)

export async function signOutToAuth(
  destination: '/auth' | '/auth?password=changed' = '/auth'
) {
  try {
    await supabase.auth.signOut({ scope: 'local' })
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
      window.location.replace(destination)
    }
  }
}
