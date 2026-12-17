import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import '@/shared/styles/global.scss'
import { App } from './App'
import { supabase } from '@/shared/api/supabase'
import {
  DATA_CHANGED_EVENT,
  type WorkspaceChange,
} from '@/shared/api/materials'
import { ToastViewport } from '@/shared/ui/ToastViewport'
import { ActionDialogViewport } from '@/shared/ui/ActionDialogViewport'

import '@fontsource-variable/inter'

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

const materialQueries = [
  'catalog-page',
  'own-materials',
  'dashboard-additions',
  'my-material-additions',
  'space-materials',
  'space-attach-catalog',
]
const changedQueries: Record<WorkspaceChange, string[]> = {
  materials: materialQueries,
  spaces: [
    ...materialQueries,
    'catalog-own-spaces',
    'public-spaces',
    'subscribed-spaces',
  ],
  subscriptions: ['subscribed-spaces'],
  tests: [],
}

function refreshWorkspace(event: Event) {
  const kind = (event as CustomEvent<WorkspaceChange>).detail ?? 'materials'
  const keys = changedQueries[kind]
  if (keys.includes('catalog-page')) {
    void queryClient.cancelQueries({ queryKey: ['catalog-page'] })
  }
  void queryClient.invalidateQueries({
    predicate: ({ queryKey: [key] }) =>
      key === 'dashboard' ||
      key === 'space' ||
      key === 'space-preview' ||
      (typeof key === 'string' && keys.includes(key)),
  })
}

window.addEventListener(DATA_CHANGED_EVENT, refreshWorkspace)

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
  import.meta.hot.dispose(() => {
    authListener.subscription.unsubscribe()
    window.removeEventListener(DATA_CHANGED_EVENT, refreshWorkspace)
  })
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
