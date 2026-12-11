import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import LandingPage from '@/components/pages/LandingPage'
import HowItWorksPage from '@/components/pages/HowItWorksPage'
import LoginPage from '@/components/pages/LoginPage'
import SignUpPage from '@/components/pages/SignUpPage'
import DevSpotsPage from '@/components/pages/DevSpotsPage'
import MapExplorerPage from '@/components/pages/MapExplorerPage'
import SpotDetailPage from '@/components/pages/SpotDetailPage'
import AuthenticatedLayout from '@/components/layout/AuthenticatedLayout'
import DashboardPage from '@/components/pages/DashboardPage'
import { NotFoundPage } from '@/components/pages/AuthenticatedPages'
import FavoritesPage from '@/components/pages/FavoritesPage'
import PreferencesPage from '@/components/pages/PreferencesPage'
import ProfilePage from '@/components/pages/ProfilePage'
import { AuthProvider, useAuth } from '@/auth/AuthContext'
import ProtectedRoute from '@/auth/ProtectedRoute'
import GuestRoute from '@/auth/GuestRoute'
import { PAGES } from '@/pages'
import { ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage } from '@/components/pages/AccountEmailPages'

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
          <Route path={PAGES.forgotPassword} element={<ForgotPasswordPage />} />
          <Route path={PAGES.resetPassword} element={<ResetPasswordPage />} />
          <Route path={PAGES.verifyEmail} element={<VerifyEmailPage />} />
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
              <Route path={PAGES.howItWorks} element={<HowItWorksPage />} />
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