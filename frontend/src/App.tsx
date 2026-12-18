import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'

import { resetPasswordPath } from '@/shared/api/passwordRecovery'
import { ProtectedRoute } from '@/shared/auth/ProtectedRoute'
import { useModalScrollLock } from '@/shared/ui/Modal/useModalScrollLock'

const AuthPage = lazy(() =>
  import('@/pages/auth/AuthPage').then(({ AuthPage }) => ({
    default: AuthPage,
  }))
)
const PasswordResetConfirmPage = lazy(() =>
  import('@/pages/auth/PasswordRecoveryPage').then(
    ({ PasswordResetConfirmPage }) => ({ default: PasswordResetConfirmPage })
  )
)
const PasswordResetRequestPage = lazy(() =>
  import('@/pages/auth/PasswordRecoveryPage').then(
    ({ PasswordResetRequestPage }) => ({ default: PasswordResetRequestPage })
  )
)
const Home = lazy(() =>
  import('@/pages/home/Home').then(({ Home }) => ({ default: Home }))
)
const CatalogPage = lazy(() =>
  import('@/pages/catalog/CatalogPage').then(({ CatalogPage }) => ({
    default: CatalogPage,
  }))
)
const SpacesPage = lazy(() =>
  import('@/pages/spaces/SpacesPage').then(({ SpacesPage }) => ({
    default: SpacesPage,
  }))
)
const SpaceDetailPage = lazy(() =>
  import('@/pages/spaces/SpaceDetailPage/SpaceDetailPage').then(
    ({ SpaceDetailPage }) => ({ default: SpaceDetailPage })
  )
)
const MyMaterialsPage = lazy(() =>
  import('@/pages/materials/MyMaterialsPage').then(({ MyMaterialsPage }) => ({
    default: MyMaterialsPage,
  }))
)
const TestPage = lazy(() =>
  import('@/pages/tests/TestPage').then(({ TestPage }) => ({
    default: TestPage,
  }))
)
const TestResultsPage = lazy(() =>
  import('@/pages/tests/TestResultsPage').then(({ TestResultsPage }) => ({
    default: TestResultsPage,
  }))
)

export function App() {
  useModalScrollLock()

  return (
    <BrowserRouter>
      <Suspense fallback={<p role="status">Загрузка страницы…</p>}>
        <Routes>
          <Route path="/auth" element={<AuthPage />} />
          <Route
            path="/auth/forgot-password"
            element={<PasswordResetRequestPage />}
          />
          <Route
            path={resetPasswordPath}
            element={
              <Suspense fallback={<p role="status">Проверяем ссылку…</p>}>
                <PasswordResetConfirmPage />
              </Suspense>
            }
          />

          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Home />
              </ProtectedRoute>
            }
          />

          <Route
            path="/catalog"
            element={
              <ProtectedRoute>
                <CatalogPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/spaces"
            element={
              <ProtectedRoute>
                <SpacesPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/spaces/:id"
            element={
              <ProtectedRoute>
                <SpaceDetailPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/my-materials"
            element={
              <ProtectedRoute>
                <MyMaterialsPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/tests/:testId"
            element={
              <ProtectedRoute>
                <TestPage />
              </ProtectedRoute>
            }
          />

          <Route
            path="/test-attempts/:attemptId"
            element={
              <ProtectedRoute>
                <TestResultsPage />
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
