import type { ReactNode } from 'react'
import { Navigate } from 'react-router-dom'
import { useSession } from './useSession'

// пускает на страницу только вошедших, остальных отправляет на /auth
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { session, loading } = useSession()

  if (loading) return null
  if (!session) return <Navigate to="/auth" replace />

  return children
}
