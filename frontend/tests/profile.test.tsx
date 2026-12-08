// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from '../src/App'
import { clearSession, getAccessToken } from '../src/auth/session'
import '../src/i18n'

const user = { id: 1, first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com' }
const token = 'token'

beforeEach(() => {
    sessionStorage.clear()
    window.history.replaceState({}, '', '/profile')
})
afterEach(() => { cleanup(); clearSession(); vi.unstubAllGlobals(); sessionStorage.clear() })

function setup(handler: (path: string, init?: RequestInit) => Response) {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const path = new URL(input.toString()).pathname
        if (path === '/api/auth/refresh') {
            const response = handler('/api/auth/me')
            return Response.json({ user: await response.json(), token, token_type: 'bearer' })
        }
        return handler(path, init)
    })
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    return fetchMock
}

it('protects the profile route', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 401 })))
    render(<App />)
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
})

it('saves trimmed names with the bearer token and updates the sidebar', async () => {
    const fetchMock = setup((_path, init) => init?.method === 'PATCH'
        ? Response.json({ ...user, first_name: 'Grace', last_name: 'Hopper' }) : Response.json(user))
    const interaction = userEvent.setup()
    const first = await screen.findByLabelText('First name')
    expect(screen.getByLabelText('Email')).toHaveValue(user.email)
    expect(screen.getByLabelText('Email')).toHaveAttribute('readonly')
    await interaction.clear(first)
    await interaction.type(first, ' Grace ')
    await interaction.clear(screen.getByLabelText('Last name'))
    await interaction.type(screen.getByLabelText('Last name'), ' Hopper ')
    await interaction.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByText('Profile updated.')).toBeVisible()
    expect(screen.getAllByText('Grace Hopper')).toHaveLength(2)
    expect(screen.getAllByText('GH')).toHaveLength(2)
    const [url, init] = fetchMock.mock.calls[1]
    expect(new URL(url.toString()).pathname).toBe('/api/auth/me')
    expect(init?.method).toBe('PATCH')
    expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${token}`)
    expect(JSON.parse(init?.body as string)).toEqual({ first_name: 'Grace', last_name: 'Hopper' })
})

it('validates input and retains names on API errors', async () => {
    const fetchMock = setup((_path, init) => init?.method === 'PATCH'
        ? Response.json({ detail: 'Unable to save' }, { status: 400 }) : Response.json(user))
    const interaction = userEvent.setup()
    const first = await screen.findByLabelText('First name')
    await interaction.clear(first)
    await interaction.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(first).toHaveAttribute('aria-invalid', 'true')
    expect(first).toHaveAccessibleDescription('Enter your name.')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await interaction.type(first, 'Grace')
    await interaction.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.')
    expect(first).toHaveValue('Grace')
    expect(screen.getAllByText('Ada Lovelace')).toHaveLength(2)
})

it('validates and changes the password, retaining fields on failure and clearing on success', async () => {
    let fail = true
    const fetchMock = setup((_path, init) => {
        if (init?.method !== 'POST') return Response.json(user)
        return fail ? Response.json({ detail: 'Incorrect password' }, { status: 400 }) : Response.json({ user, token: 'new-token' })
    })
    const interaction = userEvent.setup()
    await screen.findByLabelText('Current password')
    const button = screen.getByRole('button', { name: 'Change password' })
    await interaction.click(button)
    expect(screen.getByLabelText('Current password')).toHaveAccessibleDescription('Enter your current password.')
    await interaction.type(screen.getByLabelText('Current password'), 'old-password')
    await interaction.type(screen.getByLabelText('New password'), 'short')
    await interaction.click(button)
    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription('Use between 8 and 1024 characters.')
    await interaction.type(screen.getByLabelText('New password'), 'password')
    await interaction.click(button)
    expect(screen.getByLabelText('Confirm new password')).toHaveAccessibleDescription('Confirm your new password.')
    await interaction.type(screen.getByLabelText('Confirm new password'), 'wrong')
    await interaction.click(button)
    expect(screen.getByLabelText('Confirm new password')).toHaveAccessibleDescription('Passwords do not match.')
    await interaction.clear(screen.getByLabelText('Confirm new password'))
    await interaction.type(screen.getByLabelText('Confirm new password'), 'shortpassword')
    await interaction.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong.')
    expect(screen.getByLabelText('Current password')).toHaveValue('old-password')
    const [url, init] = fetchMock.mock.calls[1]
    expect(new URL(url.toString()).pathname).toBe('/api/auth/change-password')
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${token}`)
    expect(JSON.parse(init?.body as string)).toEqual({ current_password: 'old-password', new_password: 'shortpassword' })
    fail = false
    await interaction.click(button)
    expect(await screen.findByText('Password changed.')).toBeVisible()
    expect(getAccessToken()).toBe('new-token')
    expect(screen.getByLabelText('Current password')).toHaveValue('')
    expect(screen.getByLabelText('New password')).toHaveValue('')
    expect(screen.getByLabelText('Confirm new password')).toHaveValue('')
})

it('shows profile header, placeholders, and logs out', async () => {
    setup(() => Response.json(user))
    const interaction = userEvent.setup()
    await screen.findByLabelText('First name')
    const header = screen.getByRole('heading', { name: 'Profile' }).nextElementSibling as HTMLElement
    expect(within(header).getByText('AL')).toBeVisible()
    expect(within(header).getByText('Ada Lovelace')).toBeVisible()
    expect(within(header).getByText(user.email)).toBeVisible()
    expect(within(header).queryByText(/Member since/)).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Personal details' })).toBeVisible()
    const personal = screen.getByRole('form', { name: 'Personal details' })
    const security = screen.getByRole('form', { name: 'Change password' })
    const logout = screen.getByRole('region', { name: 'Log out' })
    expect(within(personal).getByLabelText('Email')).toHaveValue(user.email)
    expect(within(security).getByLabelText('Current password')).toBeVisible()
    expect(within(logout).getByRole('button', { name: 'Log out' })).toBeVisible()
    expect(logout).not.toContainElement(security)
    await interaction.click(screen.getByRole('button', { name: 'Log out' }))
    expect(window.location.pathname).toBe('/login')
    expect(sessionStorage.getItem('access_token')).toBeNull()
})

it('shows logout failure and keeps the user signed in', async () => {
    setup((path) => path === '/api/auth/logout' ? new Response(null, { status: 403 }) : Response.json(user))
    const interaction = userEvent.setup()
    await screen.findByLabelText('First name')
    await interaction.click(screen.getByRole('button', { name: 'Log out' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to log out')
    expect(window.location.pathname).toBe('/profile')
})

it('provides independent password visibility toggles and field errors', async () => {
    const fetchMock = setup(() => Response.json(user))
    const interaction = userEvent.setup()
    await screen.findByLabelText('First name')
    for (const [label, toggle] of [['Current password', 'current password'], ['New password', 'new password'], ['Confirm new password', 'confirm new password']]) {
        const input = screen.getByLabelText(label)
        expect(input).toHaveAttribute('type', 'password')
        await interaction.click(screen.getByRole('button', { name: `Show ${toggle}` }))
        expect(input).toHaveAttribute('type', 'text')
        await interaction.click(screen.getByRole('button', { name: `Hide ${toggle}` }))
        expect(input).toHaveAttribute('type', 'password')
    }
    await interaction.clear(screen.getByLabelText('First name'))
    await interaction.clear(screen.getByLabelText('Last name'))
    await interaction.click(screen.getByRole('button', { name: 'Save changes' }))
    for (const label of ['First name', 'Last name']) {
        expect(screen.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true')
        expect(screen.getByLabelText(label)).toHaveAccessibleDescription('Enter your name.')
        expect(screen.getByLabelText(label)).toHaveAttribute('maxLength', '100')
    }
    await interaction.click(screen.getByRole('button', { name: 'Change password' }))
    for (const label of ['Current password', 'New password', 'Confirm new password']) {
        expect(screen.getByLabelText(label)).toHaveAttribute('aria-invalid', 'true')
        expect(screen.getByLabelText(label)).toHaveAttribute('aria-describedby')
        expect(screen.getByLabelText(label)).toHaveAttribute('maxLength', '1024')
    }
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'x'.repeat(1025) } })
    await interaction.click(screen.getByRole('button', { name: 'Change password' }))
    expect(screen.getByLabelText('New password')).toHaveAccessibleDescription('Use between 8 and 1024 characters.')
    expect(fetchMock).toHaveBeenCalledTimes(1)
})

it('shows the creation date when supplied by the API', async () => {
    setup(() => Response.json({ ...user, created_at: '2025-01-02' }))
    expect(await screen.findByText('Member since 2025-01-02')).toBeVisible()
})