import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { isCurrentSessionToken, logoutSession, refreshSession, RefreshError, saveSession, subscribeSession } from '@/auth/session'

export type AuthUser = {
    id: number
    first_name: string
    last_name: string
    email: string
    created_at?: string
}

export type AuthResult = { user: AuthUser; token: string; token_type?: string }

type AuthContextValue = {
    user: AuthUser | null
    loading: boolean
    login: (result: AuthResult) => void
    logout: () => Promise<void>
    updateUser: (user: AuthUser, token: string) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<AuthUser | null>(null)
    const [loading, setLoading] = useState(true)
    const [restoreError, setRestoreError] = useState(false)
    const [attempt, setAttempt] = useState(0)
    const revision = useRef(0)

    useEffect(() => {
        return subscribeSession((result) => {
            revision.current++
            setUser(result?.user ?? null)
            setRestoreError(false)
            setLoading(false)
        })
    }, [])

    useEffect(() => {
        sessionStorage.removeItem('access_token')
        sessionStorage.removeItem('refresh_token')
        localStorage.removeItem('access_token')
        localStorage.removeItem('refresh_token')
        let active = true
        const current = revision.current
        async function restore() {
            try {
                await refreshSession()
            } catch (error) {
                if (active && revision.current === current && !(error instanceof RefreshError && error.status === 401)) setRestoreError(true)
            } finally {
                if (active && revision.current === current) setLoading(false)
            }
        }
        void restore()
        return () => { active = false }
    }, [attempt])

    function login(result: AuthResult) {
        saveSession(result)
    }

    function logout() {
        return logoutSession()
    }

    function updateUser(updated: AuthUser, token: string) {
        if (!isCurrentSessionToken(token)) return
        revision.current++
        setUser(updated)
    }

    return <AuthContext.Provider value={{ user, loading, login, logout, updateUser }}>
        {restoreError ? <main className="p-6"><p role="alert">Unable to restore your session. Please try again.</p><button type="button" onClick={() => { setRestoreError(false); setLoading(true); setAttempt((value) => value + 1) }}>Retry</button></main> : children}
    </AuthContext.Provider>
}

export function useAuth() {
    const auth = useContext(AuthContext)
    if (!auth) throw new Error('useAuth must be used within AuthProvider')
    return auth
}