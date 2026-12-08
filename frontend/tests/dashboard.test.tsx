// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DashboardPage from '../src/components/pages/DashboardPage'
import type { Spot } from '../src/types/dashboard'
import '../src/i18n'

const service = vi.hoisted(() => ({
  getDashboardStats: vi.fn(),
  getFeaturedSpots: vi.fn(),
}))

vi.mock('../src/services/dashboard', () => service)
vi.mock('../src/auth/AuthContext', () => ({ useAuth: () => ({ user: { first_name: 'Ada' }, loading: false }) }))

const stats = { totalSpots: 2, bySafety: { promising: 1, caution: 1, unsafe: 0 } }
const spots: Spot[] = [
  { id: 1, name: 'Cala Alpha', location: [3.3, 39.5], safety: 'promising', difficulty: 2, heightM: 5, imageUrl: null },
  { id: 2, name: 'Cala Beta', location: [3.4, 39.6], safety: 'caution', difficulty: 3, heightM: 8, imageUrl: null },
]
const headings = ['Summary statistics', 'Cliff jumping locations']

function section(name: string) {
  const heading = screen.getByRole('heading', { name })
  const container = heading.closest('section')
  expect(container, `${name} should be contained in a section`).not.toBeNull()
  return within(container!)
}

function renderDashboard() {
  return render(<MemoryRouter><DashboardPage /></MemoryRouter>)
}

beforeEach(() => {
  vi.resetAllMocks()
  service.getDashboardStats.mockResolvedValue(stats)
  service.getFeaturedSpots.mockResolvedValue(spots)
})

afterEach(cleanup)

describe('dashboard', () => {
  it('shows loading independently in every section until its request completes', async () => {
    let resolveSpots!: (value: Spot[]) => void
    service.getFeaturedSpots.mockReturnValue(new Promise<Spot[]>((resolve) => { resolveSpots = resolve }))
    renderDashboard()
    for (const heading of headings) expect(section(heading).getByText('Loading...')).toBeVisible()
    expect(await section(headings[0]).findByText('2')).toBeVisible()
    expect(section('Cliff jumping locations').getByText('Loading...')).toBeVisible()
    resolveSpots(spots)
    expect(await screen.findByText('Cala Alpha')).toBeVisible()
  })

  it('shows each empty collection without hiding populated sections', async () => {
    service.getFeaturedSpots.mockResolvedValue([])
    renderDashboard()
    expect(await section(headings[1]).findByText('No data available.')).toBeVisible()
    expect(section(headings[0]).queryByText('No data available.')).not.toBeInTheDocument()
  })

  it('shows zero counts when there are no spots', async () => {
    service.getDashboardStats.mockResolvedValue({ totalSpots: 0, bySafety: { promising: 0, caution: 0, unsafe: 0 } })
    service.getFeaturedSpots.mockResolvedValue([])
    renderDashboard()
    expect(await section(headings[1]).findByText('No data available.')).toBeVisible()
    await waitFor(() => expect(section(headings[0]).getAllByText('0')).toHaveLength(4))
  })

  it.each([
    ['Summary statistics', 'getDashboardStats', stats],
    ['Cliff jumping locations', 'getFeaturedSpots', spots],
  ] as const)('isolates an error and retries only %s', async (heading, method, result) => {
    service[method].mockRejectedValueOnce(new Error('offline')).mockResolvedValue(result)
    const interaction = userEvent.setup()
    renderDashboard()
    expect(await section(heading).findByText('Unable to load data.')).toBeVisible()
    const otherHeading = heading === headings[1] ? headings[0] : headings[1]
    expect(await section(otherHeading).findByText(heading === headings[1] ? '2' : 'Cala Alpha')).toBeVisible()
    const calls = Object.fromEntries(Object.entries(service).filter(([, value]) => typeof value === 'function').map(([key, value]) => [key, value.mock.calls.length]))
    await interaction.click(section(heading).getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(section(heading).queryByText('Unable to load data.')).not.toBeInTheDocument())
    expect(service[method]).toHaveBeenCalledTimes(calls[method] + 1)
    for (const [key, count] of Object.entries(calls)) {
      if (key !== method) expect(service[key as keyof typeof service]).toHaveBeenCalledTimes(count)
    }
  })

  it('shows real spot counts and verdicts without sample sections', async () => {
    renderDashboard()
    await screen.findByText('Cala Alpha')
    const summary = section(headings[0])
    for (const [label, count] of [['Cliff jumping spots', '2'], ['Promising', '1'], ['Caution – check', '1'], ['Unsafe', '0']]) {
      const card = summary.getByText(label).closest('li')
      expect(card).not.toBeNull()
      expect(within(card!).getByText(count)).toBeVisible()
    }
    expect(screen.queryByText(/sample data/i)).not.toBeInTheDocument()
    for (const heading of ['Water quality observations', 'Potential oil spill detections', 'Recent environmental alerts']) {
      expect(screen.queryByRole('heading', { name: heading })).not.toBeInTheDocument()
    }
    expect(section(headings[1]).getByText('Cala Beta')).toBeVisible()
  })

  it('provides links to the relevant pages', async () => {
    renderDashboard()
    await screen.findByText('Cala Alpha')
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    expect(hrefs).toEqual(['/map'])
  })

})