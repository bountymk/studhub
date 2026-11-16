import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

if (!url || !key) {
  throw new Error(
    'Не заданы VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY в frontend/.env.local'
  )
}

// сессия хранится в localStorage и обновляется автоматически
export const supabase = createClient(url, key)
