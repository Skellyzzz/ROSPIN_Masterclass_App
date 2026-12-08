import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'

export default function GuestRoute() {
    const { user, loading } = useAuth()

    if (loading) return <p role="status">Loading session…</p>
    return user ? <Navigate to="/dashboard" replace /> : <Outlet />
}