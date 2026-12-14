import { Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'

import { AuthPage } from '@/pages/auth/AuthPage'
import {
  PasswordResetConfirmPage,
  PasswordResetRequestPage,
} from '@/pages/auth/PasswordRecoveryPage'
import { resetPasswordPath } from '@/shared/api/passwordRecovery'
import { Home } from '@/pages/home/Home'
import { CatalogPage } from '@/pages/catalog/CatalogPage'
import { SpacesPage } from '@/pages/spaces/SpacesPage'
import { SpaceDetailPage } from '@/pages/spaces/SpaceDetailPage/SpaceDetailPage'
import { ProtectedRoute } from '@/shared/auth/ProtectedRoute'
import { TestPage } from '@/pages/tests/TestPage'
import { TestResultsPage } from '@/pages/tests/TestResultsPage'
import { MyMaterialsPage } from '@/pages/materials/MyMaterialsPage'
import { useModalScrollLock } from '@/shared/ui/Modal/useModalScrollLock'

export function App() {
  useModalScrollLock()

  return (
    <BrowserRouter>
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
    </BrowserRouter>
  )
}
