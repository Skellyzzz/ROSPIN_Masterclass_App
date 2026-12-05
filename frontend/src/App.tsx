import { BrowserRouter, Route, Routes } from 'react-router-dom'
import LandingPage from '@/components/pages/LandingPage'
import LoginPage from '@/components/pages/LoginPage'
import SignUpPage from '@/components/pages/SignUpPage'
import DevSpotsPage from '@/components/pages/DevSpotsPage'
import { PAGES } from '@/pages'

export default function App() {
  return (
      <BrowserRouter>
        <Routes>
          <Route path={PAGES.home} element={<LandingPage />} />
          <Route path={PAGES.login} element={<LoginPage />} />
          <Route path={PAGES.signup} element={<SignUpPage />} />
          {/* API check page, only in `npm run dev`; left out of production builds */}
          {import.meta.env.DEV && <Route path="/dev/spots" element={<DevSpotsPage />} />}
        </Routes>
      </BrowserRouter>
  )
}