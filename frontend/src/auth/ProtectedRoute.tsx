import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { PAGES } from '@/pages'

export default function ProtectedRoute() {
    const { user, loading } = useAuth()
    const location = useLocation()

    if (loading) return <p role="status">Loading session…</p>
    return user ? <Outlet /> : <Navigate to={PAGES.login} state={{ from: location }} replace />
}