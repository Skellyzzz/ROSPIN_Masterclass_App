// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import '../src/i18n'

const user = { id: 1, first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com' }
const token = 'test-access-token'
const routes = ['/dashboard', '/map', '/spots', '/water-quality', '/oil-spill']

function renderApp(path: string, authenticated = true) {
  window.history.replaceState({}, '', path)
  if (authenticated) sessionStorage.setItem('access_token', token)
  render(<App />)
}

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
  window.innerWidth = 1024
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input.toString() : input.url, window.location.origin)
    if (url.pathname === '/api/auth/login' && init?.method === 'POST') {
      return Response.json({ user, token, token_type: 'bearer' })
    }
    if (url.pathname === '/api/auth/me') {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
      return headers.get('Authorization') === `Bearer ${token}`
        ? Response.json(user)
        : Response.json({ detail: 'Invalid or missing credentials' }, { status: 401 })
    }
    return Response.json({ detail: `Unexpected request: ${url.pathname}` }, { status: 404 })
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  sessionStorage.clear()
  localStorage.clear()
})

describe('authenticated layout', () => {
  it('shows the GIS prototype inside the authenticated map page', async () => {
    renderApp('/map')
    const map = await screen.findByTitle('Mallorca GIS map')
    expect(map).toHaveAttribute('src', '/gis-prototype/index.html')
    expect(screen.getByText(/always check conditions on site/i)).toBeVisible()
  })
  it('provides navigation links to all authenticated routes and follows them', async () => {
    const interaction = userEvent.setup()
    renderApp('/dashboard')
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    for (const route of routes) {
      const link = within(nav).getAllByRole('link').find((item) => item.getAttribute('href') === route)
      expect(link, `navigation link to ${route}`).toBeDefined()
      await interaction.click(link!)
      await waitFor(() => expect(window.location.pathname).toBe(route))
    }
  })

  it('marks Spots active on a nested spot route', async () => {
    renderApp('/spots/123')
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    const link = within(nav).getAllByRole('link').find((item) => item.getAttribute('href') === '/spots')
    expect(link).toHaveAttribute('aria-current', 'page')
  })

  it('opens the mobile drawer and closes it with Escape', async () => {
    const interaction = userEvent.setup()
    window.innerWidth = 375
    window.dispatchEvent(new Event('resize'))
    renderApp('/dashboard')
    await interaction.click(await screen.findByRole('button', { name: 'Open menu' }))
    expect(screen.getByRole('button', { name: 'Close menu' })).toBeVisible()
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'true')
    await interaction.keyboard('{Escape}')
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Close menu backdrop' })).not.toBeInTheDocument()
  })

  it('closes the mobile drawer when navigating', async () => {
    const interaction = userEvent.setup()
    window.innerWidth = 375
    window.dispatchEvent(new Event('resize'))
    renderApp('/dashboard')
    await interaction.click(await screen.findByRole('button', { name: 'Open menu' }))
    const nav = screen.getByRole('navigation', { name: 'Main' })
    const link = within(nav).getAllByRole('link').find((item) => item.getAttribute('href') === '/map')
    expect(link).toBeDefined()
    await interaction.click(link!)
    await waitFor(() => expect(window.location.pathname).toBe('/map'))
    expect(screen.getByRole('button', { name: 'Open menu' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Close menu backdrop' })).not.toBeInTheDocument()
  })

  it('shows the user name and initials and logs out to login', async () => {
    const interaction = userEvent.setup()
    renderApp('/dashboard')
    expect(await screen.findByText(/Ada Lovelace/i)).toBeVisible()
    expect(screen.getByText('AL')).toBeVisible()
    await interaction.click(screen.getByRole('button', { name: 'Logout' }))
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(sessionStorage.getItem('access_token')).toBeNull()
  })

  it('redirects an unauthenticated visitor from a protected route to login', async () => {
    renderApp('/dashboard', false)
    await waitFor(() => expect(window.location.pathname).toBe('/login'))
    expect(await screen.findByLabelText('Email')).toBeVisible()
  })

  it('redirects to the dashboard after a successful login', async () => {
    const interaction = userEvent.setup()
    renderApp('/login', false)
    await interaction.type(screen.getByLabelText('Email'), user.email)
    await interaction.type(screen.getByLabelText('Password'), 'password123')
    await interaction.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeVisible()
  })
})