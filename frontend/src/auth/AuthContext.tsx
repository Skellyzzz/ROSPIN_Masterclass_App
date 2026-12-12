import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { config } from '@/config'

export type AuthUser = {
    id: number
    first_name: string
    last_name: string
    email: string
    email_verified?: boolean
    has_password?: boolean
    created_at?: string
}

export type AuthResult = { user: AuthUser; token: string }

type AuthContextValue = {
    user: AuthUser | null
    loading: boolean
    login: (result: AuthResult) => void
    logout: () => void
    updateUser: (user: AuthUser, token: string) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)
const tokenKey = 'access_token'

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<AuthUser | null>(null)
    const [loading, setLoading] = useState(true)
    const revision = useRef(0)

    useEffect(() => {
        const token = sessionStorage.getItem(tokenKey)
        if (!token) {
            setLoading(false)
            return
        }

        const controller = new AbortController()
        const current = revision.current
        async function restore() {
            try {
                const response = await fetch(config.apiUrl + '/api/auth/me', {
                    headers: { Accept: 'application/json', Authorization: `Bearer ${token}` },
                    signal: controller.signal,
                })
                if (!response.ok) throw new Error('Unable to restore session')
                const restored = await response.json() as AuthUser
                if (!controller.signal.aborted && revision.current === current) setUser(restored)
            } catch {
                if (!controller.signal.aborted && revision.current === current) {
                    sessionStorage.removeItem(tokenKey)
                    setUser(null)
                }
            } finally {
                if (!controller.signal.aborted && revision.current === current) setLoading(false)
            }
        }
        void restore()
        return () => controller.abort()
    }, [])

    function login(result: AuthResult) {
        revision.current++
        sessionStorage.setItem(tokenKey, result.token)
        setUser(result.user)
        setLoading(false)
    }

    function logout() {
        revision.current++
        sessionStorage.removeItem(tokenKey)
        setUser(null)
        setLoading(false)
    }

    function updateUser(updated: AuthUser, token: string) {
        if (sessionStorage.getItem(tokenKey) !== token) return
        revision.current++
        setUser(updated)
    }

    return <AuthContext.Provider value={{ user, loading, login, logout, updateUser }}>{children}</AuthContext.Provider>
}

// The signed-in user, or null when signed out or outside AuthProvider.
export function useCurrentUser(): AuthUser | null {
    return useContext(AuthContext)?.user ?? null
}

export function useAuth() {
    const auth = useContext(AuthContext)
    if (!auth) throw new Error('useAuth must be used within AuthProvider')
    return auth
}