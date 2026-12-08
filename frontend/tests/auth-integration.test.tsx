// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { clearSession, fetchWithSession, getAccessToken, logoutSession, saveSession } from '../src/auth/session'
import { AuthProvider, useAuth } from '../src/auth/AuthContext'
import { apiAuthenticated, apiPost, ApiError } from '../src/api/client'
import AccountActionPage from '../src/components/pages/AccountActionPage'

const user = { id: 1, first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com' }
const session = { user, token: 'old', token_type: 'bearer' }
afterEach(() => { cleanup(); clearSession(); vi.unstubAllGlobals() })

it('coalesces concurrent 401s and retries with the rotated token', async () => {
    saveSession(session)
    let release!: (response: Response) => void
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        if (input.toString().endsWith('/api/auth/refresh')) return new Promise<Response>((resolve) => { release = resolve })
        return Promise.resolve(new Headers(init?.headers).get('Authorization') === 'Bearer old' ? new Response(null, { status: 401 }) : Response.json(user))
    })
    vi.stubGlobal('fetch', fetchMock)
    const first = fetchWithSession('/one', {}, 'old')
    const second = fetchWithSession('/two', {}, 'old')
    await waitFor(() => expect(release).toBeDefined())
    release(Response.json({ ...session, token: 'new' }))
    expect((await Promise.all([first, second])).map((response) => response.status)).toEqual([200, 200])
    expect(fetchMock.mock.calls.filter(([url]) => url.toString().endsWith('/api/auth/refresh'))).toHaveLength(1)
    expect(getAccessToken()).toBe('new')
    const refresh = fetchMock.mock.calls.find(([url]) => url.toString().endsWith('/api/auth/refresh'))![1]
    expect(refresh?.credentials).toBe('include')
    expect(refresh?.body).toBeUndefined()
    expect(sessionStorage.getItem('refresh_token')).toBeNull()
})

it('does not restore a session after logout during refresh', async () => {
    saveSession(session)
    let release!: (response: Response) => void
    vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL) => input.toString().endsWith('/api/auth/refresh')
        ? new Promise<Response>((resolve) => { release = resolve }) : Promise.resolve(new Response(null, { status: input.toString().endsWith('/api/auth/logout') ? 204 : 401 }))))
    const request = fetchWithSession('/one', {}, 'old')
    await waitFor(() => expect(release).toBeDefined())
    const logout = logoutSession()
    release(Response.json({ ...session, token: 'new' }))
    await logout
    await expect(request).rejects.toThrow()
    expect(sessionStorage.getItem('access_token')).toBeNull()
    expect(sessionStorage.getItem('refresh_token')).toBeNull()
})

it('clears an expired refresh token', async () => {
    saveSession(session)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })))
    await expect(fetchWithSession('/one', {}, 'old')).rejects.toThrow()
    expect(sessionStorage.getItem('access_token')).toBeNull()
    expect(sessionStorage.getItem('refresh_token')).toBeNull()
})

it('reports an expired refresh as an authentication error, not a network error', async () => {
    saveSession(session)
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ detail: 'Invalid refresh token' }, { status: 401 })))
    const error = await apiAuthenticated('/api/auth/me', 'PATCH', {}, 'old').catch((err: unknown) => err)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 401, message: 'Invalid refresh token' })
    expect(getAccessToken()).toBeNull()
})

it('keeps the session when refresh fails due to a server error', async () => {
    saveSession(session)
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => input.toString().endsWith('/refresh')
        ? Response.json({ detail: 'Unavailable' }, { status: 503 }) : new Response(null, { status: 401 })))
    const error = await apiAuthenticated('/api/auth/me', 'PATCH', {}, 'old').catch((err: unknown) => err)
    expect(error).toMatchObject({ status: 503, message: 'Unavailable' })
    expect(getAccessToken()).toBe('old')
})

it('does not retry an old request with a different login', async () => {
    saveSession(session)
    let release!: (response: Response) => void
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => { release = resolve }))
    vi.stubGlobal('fetch', fetchMock)
    const request = fetchWithSession('/one', {}, 'old')
    saveSession({ ...session, token: 'other' })
    release(new Response(null, { status: 401 }))
    await expect(request).rejects.toThrow('Session changed')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(getAccessToken()).toBe('other')
})

it('waits for an in-flight refresh before revoking the cookie on logout', async () => {
    saveSession(session)
    let release!: (response: Response) => void
    const fetchMock = vi.fn((input: RequestInfo | URL) => input.toString().endsWith('/refresh')
        ? new Promise<Response>((resolve) => { release = resolve }) : Promise.resolve(new Response(null, { status: input.toString().endsWith('/logout') ? 204 : 401 })))
    vi.stubGlobal('fetch', fetchMock)
    const request = fetchWithSession('/one', {}, 'old')
    await waitFor(() => expect(release).toBeDefined())
    const logout = logoutSession()
    expect(fetchMock.mock.calls.some(([url]) => url.toString().endsWith('/logout'))).toBe(false)
    release(Response.json({ ...session, token: 'new' }))
    await logout
    await request.catch(() => {})
    expect(getAccessToken()).toBeNull()
    expect(fetchMock.mock.calls.filter(([url]) => url.toString().endsWith('/logout'))).toHaveLength(1)
})

it('never sends a token belonging to an earlier session', async () => {
    saveSession(session)
    saveSession({ ...session, token: 'other' })
    const fetchMock = vi.fn(async () => Response.json(user))
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchWithSession('/one', {}, 'old')).rejects.toThrow('Session changed')
    expect(fetchMock).not.toHaveBeenCalled()
})

it('refreshes when the current token has expired even if the caller held an older token', async () => {
    saveSession(session)
    saveSession({ ...session, token: 'new' }, true)
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (input.toString().endsWith('/refresh')) return Response.json({ ...session, token: 'newest' })
        return new Headers(init?.headers).get('Authorization') === 'Bearer newest' ? Response.json(user) : new Response(null, { status: 401 })
    })
    vi.stubGlobal('fetch', fetchMock)
    expect((await fetchWithSession('/one', {}, 'old')).status).toBe(200)
    expect(getAccessToken()).toBe('newest')
})

function AuthState() {
    const { user: current, loading } = useAuth()
    return <p>{loading ? 'Loading' : current?.email ?? 'Guest'}</p>
}

it('restores from the cookie after a browser restart and waits while loading', async () => {
    let release!: (response: Response) => void
    const fetchMock = vi.fn((_input: RequestInfo | URL, _init?: RequestInit) => new Promise<Response>((resolve) => { release = resolve }))
    vi.stubGlobal('fetch', fetchMock)
    sessionStorage.clear()
    localStorage.clear()
    render(<AuthProvider><AuthState /></AuthProvider>)
    expect(screen.getByText('Loading')).toBeVisible()
    release(Response.json(session))
    expect(await screen.findByText(user.email)).toBeVisible()
    expect(getAccessToken()).toBe('old')
    expect(sessionStorage.length).toBe(0)
    expect(localStorage.length).toBe(0)
    expect(fetchMock.mock.calls[0][0].toString()).toContain('/api/auth/refresh')
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'include' })
})

it('returns to guest when the cookie is revoked', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })))
    render(<AuthProvider><AuthState /></AuthProvider>)
    expect(await screen.findByText('Guest')).toBeVisible()
    expect(getAccessToken()).toBeNull()
})

it('offers a retry when session restoration fails temporarily', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(Response.json(session))
    vi.stubGlobal('fetch', fetchMock)
    render(<AuthProvider><AuthState /></AuthProvider>)
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to restore your session')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText(user.email)).toBeVisible()
})

it('sends logout with credentials and preserves the session on failure', async () => {
    saveSession(session)
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 403 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(logoutSession()).rejects.toThrow('Unable to log out')
    expect(getAccessToken()).toBe('old')
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'POST', credentials: 'include' })
    expect(fetchMock.mock.calls[0][1]?.body).toBeUndefined()
})

it.each(['/api/auth/login', '/api/auth/register', '/api/auth/google'])('includes credentials for %s', async (path) => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json(session))
    vi.stubGlobal('fetch', fetchMock)
    await apiPost(path, {})
    expect(fetchMock.mock.calls[0][1]?.credentials).toBe('include')
})

it('submits the verification token', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<MemoryRouter initialEntries={['/verify-email?token=verify-me']}><AccountActionPage action="verify" /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Verify email' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Your email has been verified.')
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({ token: 'verify-me' })
})

it('submits a reset token and new password', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    render(<MemoryRouter initialEntries={['/reset-password?token=abc']}><AccountActionPage action="reset" /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-password' } })
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'new-password' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reset password' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Your password has been reset.')
    expect(JSON.parse(fetchMock.mock.calls[0][1]!.body as string)).toEqual({ token: 'abc', new_password: 'new-password' })
})