import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import LandingPage from '@/components/pages/LandingPage'
import LoginPage from '@/components/pages/LoginPage'
import SignUpPage from '@/components/pages/SignUpPage'
import DevSpotsPage from '@/components/pages/DevSpotsPage'
import MapExplorerPage from '@/components/pages/MapExplorerPage'
import AuthenticatedLayout from '@/components/layout/AuthenticatedLayout'
import DashboardPage from '@/components/pages/DashboardPage'
import { NotFoundPage, PlaceholderPage } from '@/components/pages/AuthenticatedPages'
import { AuthProvider, useAuth } from '@/auth/AuthContext'
import ProtectedRoute from '@/auth/ProtectedRoute'
import GuestRoute from '@/auth/GuestRoute'
import { PAGES } from '@/pages'

function Home() {
  const { user, loading } = useAuth()
  if (loading) return null
  return user ? <Navigate to="/dashboard" replace /> : <LandingPage />
}

export default function App() {
  return (
      <BrowserRouter>
        <AuthProvider>
        <Routes>
          <Route path={PAGES.home} element={<Home />} />
          <Route element={<GuestRoute />}>
          <Route path={PAGES.login} element={<LoginPage />} />
          <Route path={PAGES.signup} element={<SignUpPage />} />
          </Route>
          {/* API check page, only in `npm run dev`; left out of production builds */}
          {import.meta.env.DEV && <Route path="/dev/spots" element={<DevSpotsPage />} />}
          <Route element={<ProtectedRoute />}>
            <Route element={<AuthenticatedLayout />}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/map" element={<MapExplorerPage />} />
              <Route path="/spots" element={<PlaceholderPage title="Cliff Jumping Spots" />} />
              <Route path="/spots/:id" element={<PlaceholderPage title="Cliff Jumping Spots" />} />
              <Route path="/water-quality" element={<PlaceholderPage title="Water Quality" />} />
              <Route path="/oil-spill" element={<PlaceholderPage title="Oil Spill Detection" />} />
              <Route path="/profile" element={<PlaceholderPage title="Profile" />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        </Routes>
        </AuthProvider>
      </BrowserRouter>
  )
}