import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthPage } from '@/pages/auth/AuthPage'
import { Home } from '@/pages/home/Home'
import { CatalogPage } from '@/pages/catalog/CatalogPage'
import { SpacesPage } from '@/pages/spaces/SpacesPage'

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/" element={<Home />} />
        <Route path="/catalog" element={<CatalogPage />} />
        <Route path="/spaces" element={<SpacesPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
