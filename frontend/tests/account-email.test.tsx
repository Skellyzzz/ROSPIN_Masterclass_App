// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../src/App'
import '../src/i18n'

const user = { id: 1, first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com' }

beforeEach(() => sessionStorage.clear())
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear() })

function serve(path: string, handler: (path: string, init?: RequestInit) => Response) {
    window.history.replaceState({}, '', path)
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => handler(new URL(input.toString()).pathname, init))
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    return fetchMock
}

function body(init?: RequestInit) {
    return JSON.parse(String(init?.body))
}

it('links to the forgot page from sign in and sends the reset email', async () => {
    const fetchMock = serve('/login', () => Response.json({ detail: 'sent' }, { status: 202 }))
    const interaction = userEvent.setup()
    await interaction.click(screen.getByRole('link', { name: 'Forgot your password?' }))
    expect(window.location.pathname).toBe('/forgot-password')
    await interaction.type(screen.getByLabelText('Email'), ' ada@example.com ')
    await interaction.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByRole('status')).toHaveTextContent('If an account uses ada@example.com')
    const [, init] = fetchMock.mock.calls[0]
    expect(body(init)).toEqual({ email: 'ada@example.com' })
})

it('resets the password with the link token and signs in', async () => {
    const fetchMock = serve('/reset-password?token=abc', (path) => path === '/api/auth/reset-password'
        ? Response.json({ user, token: 'new-token', token_type: 'bearer' }) : Response.json(user))
    await waitFor(() => expect(window.location.search).toBe(''))  // the token left the address bar
    const interaction = userEvent.setup()
    await interaction.type(screen.getByLabelText('New password'), 'brand-new-pass')
    await interaction.type(screen.getByLabelText('Confirm new password'), 'brand-new-pass')
    await interaction.click(screen.getByRole('button', { name: 'Save new password' }))
    await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
    expect(sessionStorage.getItem('access_token')).toBe('new-token')
    const reset = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/api/auth/reset-password'))
    expect(body(reset?.[1])).toEqual({ token: 'abc', new_password: 'brand-new-pass' })
})

it('shows why a reset link failed', async () => {
    serve('/reset-password?token=old', () => Response.json({ detail: 'This link is invalid or has expired. Ask for a new one.' }, { status: 400 }))
    const interaction = userEvent.setup()
    await interaction.type(screen.getByLabelText('New password'), 'brand-new-pass')
    await interaction.type(screen.getByLabelText('Confirm new password'), 'brand-new-pass')
    await interaction.click(screen.getByRole('button', { name: 'Save new password' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('invalid or has expired')
    expect(screen.getByRole('link', { name: 'Send a new link' })).toBeInTheDocument()
})

it('confirms the email from the link', async () => {
    const fetchMock = serve('/verify-email?token=xyz', () => new Response(null, { status: 204 }))
    expect(await screen.findByText('Your email is confirmed. Thank you!')).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(body(fetchMock.mock.calls[0][1])).toEqual({ token: 'xyz' })
})

it('asks unconfirmed users to confirm and can resend the link', async () => {
    sessionStorage.setItem('access_token', 'token')
    const fetchMock = serve('/profile', (path) => path === '/api/auth/resend-verification'
        ? new Response(null, { status: 204 }) : Response.json({ ...user, email_verified: false }))
    expect(await screen.findByText(/Please confirm your email/)).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Send the link again' }))
    expect(await screen.findByText(/We sent a new link/)).toBeInTheDocument()
    const resend = fetchMock.mock.calls.find(([input]) => String(input).endsWith('/api/auth/resend-verification'))
    expect(new Headers(resend?.[1]?.headers).get('Authorization')).toBe('Bearer token')
})

it('shows no banner to confirmed users', async () => {
    sessionStorage.setItem('access_token', 'token')
    serve('/profile', () => Response.json({ ...user, email_verified: true }))
    await screen.findByLabelText('First name')
    expect(screen.queryByText(/Please confirm your email/)).not.toBeInTheDocument()
})
