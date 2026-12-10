import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '@/shared/api/supabase'

// текущая сессия Supabase; loading=true, пока сессия читается из хранилища
export function useSession() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    let receivedAuthEvent = false
    const { data } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (!active) return
      receivedAuthEvent = true
      setSession(newSession)
      setLoading(false)
    })

    // A late initial read must not replace a more recent sign-in/sign-out event.
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active && !receivedAuthEvent) {
          setSession(data.session)
          setLoading(false)
        }
      })
      .catch(() => {
        if (active && !receivedAuthEvent) setLoading(false)
      })

    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  return { session, loading }
}
