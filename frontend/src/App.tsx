import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'

import { AuthPage } from '@/pages/auth/AuthPage'
import { Home } from '@/pages/home/Home'
import { CatalogPage } from '@/pages/catalog/CatalogPage'
import { SpacesPage } from '@/pages/spaces/SpacesPage'
import { SpaceDetailPage } from '@/pages/spaces/SpaceDetailPage/SpaceDetailPage'
import { ProtectedRoute } from '@/shared/auth/ProtectedRoute'
import { TestPage } from '@/pages/tests/TestPage'
import { TestResultsPage } from '@/pages/tests/TestResultsPage'
import { MyMaterialsPage } from '@/pages/materials/MyMaterialsPage'

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/auth" element={<AuthPage />} />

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
