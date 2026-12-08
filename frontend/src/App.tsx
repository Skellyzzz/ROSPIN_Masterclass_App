import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import LandingPage from '@/components/pages/LandingPage'
import LoginPage from '@/components/pages/LoginPage'
import SignUpPage from '@/components/pages/SignUpPage'
import AccountActionPage from '@/components/pages/AccountActionPage'
import DevSpotsPage from '@/components/pages/DevSpotsPage'
import MapExplorerPage from '@/components/pages/MapExplorerPage'
import SpotDetailPage from '@/components/pages/SpotDetailPage'
import AuthenticatedLayout from '@/components/layout/AuthenticatedLayout'
import DashboardPage from '@/components/pages/DashboardPage'
import { NotFoundPage } from '@/components/pages/AuthenticatedPages'
import ProfilePage from '@/components/pages/ProfilePage'
import PreferencesPage from '@/components/pages/PreferencesPage'
import FavoritesPage from '@/components/pages/FavoritesPage'
import { AuthProvider, useAuth } from '@/auth/AuthContext'
import ProtectedRoute from '@/auth/ProtectedRoute'
import GuestRoute from '@/auth/GuestRoute'
import { PAGES } from '@/pages'

function Home() {
  const { user, loading } = useAuth()
  if (loading) return <p role="status">Loading session…</p>
  return user ? <Navigate to="/dashboard" replace /> : <LandingPage />
}

export default function App() {
  return (
      <BrowserRouter>
        <AuthProvider>
        <Routes>
          <Route path={PAGES.home} element={<Home />} />
          <Route path="/forgot-password" element={<AccountActionPage action="forgot" />} />
          <Route path="/reset-password" element={<AccountActionPage action="reset" />} />
          <Route path="/verify-email" element={<AccountActionPage action="verify" />} />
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
              <Route path={PAGES.spot} element={<SpotDetailPage />} />
              <Route path={PAGES.profile} element={<ProfilePage />} />
              <Route path={PAGES.favourites} element={<FavoritesPage />} />
              <Route path={PAGES.preferences} element={<PreferencesPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        </Routes>
        </AuthProvider>
      </BrowserRouter>
  )
}