// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../src/App'
import { clearSession } from '../src/auth/session'
import type { SpotFeature } from '../src/api/types'
import '../src/i18n'

vi.mock('../src/components/map/SpotMap', () => ({
  default: ({ spots, allSpots }: { spots: SpotFeature[], allSpots: SpotFeature[] }) => (
    <div data-testid="spot-map" data-spots={JSON.stringify(spots)} data-all-spots={JSON.stringify(allSpots)} />
  ),
}))

const user = { id: 1, first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com' }
const token = 'test-access-token'
const routes = ['/dashboard', '/map', '/favourites', '/preferences']
const spot = { type: 'Feature', id: 1, geometry: { type: 'Point', coordinates: [3.1, 39.1] }, properties: { id: 1, safety: 'promising', difficulty: 1, height_m: 3 } }
let hasCookie = false

function renderApp(path: string, authenticated = true) {
  window.history.replaceState({}, '', path)
  hasCookie = authenticated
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
    if (url.pathname === '/api/auth/refresh') return hasCookie ? Response.json({ user, token, token_type: 'bearer' }) : new Response(null, { status: 401 })
    if (url.pathname === '/api/auth/logout') return new Response(null, { status: 204 })
    if (url.pathname === '/api/auth/me') {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
      return headers.get('Authorization') === `Bearer ${token}`
        ? Response.json(user)
        : Response.json({ detail: 'Invalid or missing credentials' }, { status: 401 })
    }
    if (url.pathname === '/api/spots') return Response.json({ type: 'FeatureCollection', features: [spot] })
    return Response.json({ detail: `Unexpected request: ${url.pathname}` }, { status: 404 })
  }))
})

afterEach(() => {
  cleanup()
  clearSession()
  vi.unstubAllGlobals()
  sessionStorage.clear()
  localStorage.clear()
})

describe('authenticated layout', () => {
  it('shows the map with loaded spots inside the authenticated map page', async () => {
    renderApp('/map')
    const map = await screen.findByTestId('spot-map')
    await waitFor(() => expect(map).toHaveAttribute('data-spots', JSON.stringify([spot])))
    expect(map).toHaveAttribute('data-all-spots', JSON.stringify([spot]))
    expect(screen.getByText('1 of 1 spots shown')).toBeVisible()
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

  it('marks Map Explorer active on a spot detail route', async () => {
    renderApp('/spot?id=123')
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    const link = within(nav).getAllByRole('link').find((item) => item.getAttribute('href') === '/map')
    expect(link).toHaveAttribute('aria-current', 'page')
  })

  it.each([['/favourites', 'Favourites'], ['/preferences', 'Preferences']])('shows %s and highlights its link', async (route, title) => {
    renderApp(route)
    expect(await screen.findByRole('heading', { name: route === '/favourites' ? 'My Favorites' : title })).toBeVisible()
    if (route === '/preferences') expect(screen.getByText(/cannot be loaded or saved yet/)).toBeVisible()
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(within(nav).getByRole('link', { name: title })).toHaveAttribute('aria-current', 'page')
  })

  it.each(['/spots', '/spots/123', '/water-quality', '/oil-spill'])('does not expose the removed page %s', async (route) => {
    renderApp(route)
    const nav = await screen.findByRole('navigation', { name: 'Main' })
    expect(within(nav).queryByRole('link', { name: /cliff jumping spots|water quality|oil spill detection/i })).not.toBeInTheDocument()
    expect(await screen.findByText(/page not found/i)).toBeVisible()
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
    await interaction.type(await screen.findByLabelText('Email'), user.email)
    await interaction.type(screen.getByLabelText('Password'), 'password123')
    await interaction.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(window.location.pathname).toBe('/dashboard'))
    expect(await screen.findByRole('navigation', { name: 'Main' })).toBeVisible()
  })
})