import { createClient } from '@supabase/supabase-js'
import { API_URL } from './baseUrl'

export const supabase = createClient(
  new URL(API_URL, window.location.origin).href,
  'studyhub-auth-gateway',
  { auth: { storageKey: 'studyhub-auth-session' } }
)
