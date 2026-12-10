import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import '@/shared/styles/global.scss'
import { App } from './App'
import { supabase } from '@/shared/api/supabase'
import { ToastViewport } from '@/shared/ui/ToastViewport'
import { ActionDialogViewport } from '@/shared/ui/ActionDialogViewport'

import '@fontsource/inter/400.css'
import '@fontsource/inter/500.css'
import '@fontsource/inter/600.css'
import '@fontsource/inter/700.css'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
})

// Cached private data must not survive an account change in the same browser.
let previousUserId: string | null | undefined
const { data: authListener } = supabase.auth.onAuthStateChange(
  (_event, session) => {
    const userId = session?.user.id ?? null
    if (previousUserId !== undefined && previousUserId !== userId)
      queryClient.clear()
    previousUserId = userId
  }
)
if (import.meta.hot) {
  import.meta.hot.dispose(() => authListener.subscription.unsubscribe())
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
      <ActionDialogViewport />
      <ToastViewport />
    </QueryClientProvider>
  </StrictMode>
)
