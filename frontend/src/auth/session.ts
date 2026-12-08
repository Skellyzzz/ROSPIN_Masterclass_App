import { config } from '@/config'
import type { AuthResult } from '@/auth/AuthContext'

let accessToken: string | null = null
let generation = 0
let identity = 0
let sessionTokens = new Set<string>()
let pending: Promise<AuthResult> | null = null
let pendingLogout: Promise<void> | null = null
const listeners = new Set<(result: AuthResult | null) => void>()

export class RefreshError extends Error {
    readonly status: number

    constructor(message: string, status: number) {
        super(message)
        this.status = status
    }
}

export function subscribeSession(listener: (result: AuthResult | null) => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
}

export function saveSession(result: AuthResult, rotated = false) {
    generation++
    pending = null
    if (!rotated) { identity++; sessionTokens = new Set() }
    sessionTokens.add(result.token)
    accessToken = result.token
    listeners.forEach((listener) => listener(result))
}

export function clearSession() {
    generation++
    identity++
    sessionTokens.clear()
    pending = null
    accessToken = null
    listeners.forEach((listener) => listener(null))
}

export function getAccessToken() {
    return accessToken
}

export function logoutSession(): Promise<void> {
    if (pendingLogout) return pendingLogout
    const currentIdentity = identity
    const request = (async () => {
        if (pending) await pending.catch(() => {})
        if (identity !== currentIdentity) return
        const response = await fetch(config.apiUrl + '/api/auth/logout', {
            method: 'POST', credentials: 'include', headers: { Accept: 'application/json' },
        })
        if (!response.ok) throw new Error('Unable to log out. Please try again.')
        if (identity === currentIdentity) clearSession()
    })()
    pendingLogout = request
    void request.finally(() => { if (pendingLogout === request) pendingLogout = null }).catch(() => {})
    return request
}

export function refreshSession(): Promise<AuthResult> {
    if (pendingLogout) return Promise.reject(new Error('Session changed'))
    if (pending) return pending
    const current = generation
    const request = (async () => {
        try {
            const response = await fetch(config.apiUrl + '/api/auth/refresh', {
                method: 'POST', credentials: 'include', headers: { Accept: 'application/json' },
            })
            if (!response.ok) {
                const body = await response.json().catch(() => null)
                throw new RefreshError(typeof body?.detail === 'string' ? body.detail : 'Unable to refresh session.', response.status)
            }
            const result = await response.json() as AuthResult
            if (!result.user || !result.token) throw new Error('Invalid session response')
            if (generation !== current) throw new Error('Session changed')
            saveSession(result, true)
            return result
        } catch (error) {
            if (generation === current && error instanceof RefreshError && error.status === 401) clearSession()
            throw error
        }
    })()
    pending = request
    void request.finally(() => { if (pending === request) pending = null }).catch(() => {})
    return request
}

export async function fetchWithSession(path: string, init: RequestInit, token: string): Promise<Response> {
    if (pendingLogout || !isCurrentSessionToken(token) || !accessToken) throw new Error('Session changed')
    const requestIdentity = identity
    const send = (access: string) => {
        const headers = new Headers(init.headers)
        headers.set('Authorization', `Bearer ${access}`)
        return fetch(config.apiUrl + path, { ...init, credentials: 'include', headers })
    }
    const sentToken = accessToken
    let response = await send(sentToken)
    if (response.status === 401 && !init.signal?.aborted) {
        if (identity !== requestIdentity || pendingLogout) throw new Error('Session changed')
        const current = accessToken
        if (!current) return response
        const access = current !== sentToken ? current : (await refreshSession()).token
        if (identity !== requestIdentity || pendingLogout) throw new Error('Session changed')
        if (init.signal?.aborted) return response
        response = await send(access)
        if (response.status === 401 && accessToken === access) clearSession()
    }
    return response
}

export function isCurrentSessionToken(token: string) {
    return accessToken === token || sessionTokens.has(token)
}