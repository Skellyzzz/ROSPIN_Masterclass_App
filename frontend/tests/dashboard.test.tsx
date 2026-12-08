// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DashboardPage from '../src/components/pages/DashboardPage'
import type { DashboardStats, EnvironmentalAlert, OilSpillDetection, Spot, WaterQualityObservation } from '../src/types/dashboard'

const service = vi.hoisted(() => ({
  getDashboardStats: vi.fn(),
  getFeaturedSpots: vi.fn(),
  getWaterQualityObservations: vi.fn(),
  getOilSpillDetections: vi.fn(),
  getRecentAlerts: vi.fn(),
  dashboardFlags: { useMockSpots: false, useMockWaterQuality: true, useMockOilSpills: true, useMockAlerts: true, mockLatencyMs: 0 },
}))

vi.mock('../src/services/dashboard', () => service)
vi.mock('../src/auth/AuthContext', () => ({ useAuth: () => ({ user: { first_name: 'Ada' }, loading: false }) }))

const stats: DashboardStats = {
  totalSpots: 2, waterQualityObservations: 2, potentialOilSpillDetections: 1, activeAlerts: 2,
  sources: { totalSpots: 'real', waterQualityObservations: 'mock', potentialOilSpillDetections: 'mock', activeAlerts: 'mock' },
}
const spots: Spot[] = [
  { id: 1, name: 'Cala Alpha', location: [3.3, 39.5], safety: 'promising', difficulty: 2, heightM: 5, imageUrl: null },
  { id: 2, name: 'Cala Beta', location: [3.4, 39.6], safety: 'promising', difficulty: 3, heightM: 8, imageUrl: null },
]
const water: WaterQualityObservation[] = [
  { id: 'w1', location: 'Older water', date: '2025-01-01T12:00:00Z', quality: 'poor', measurements: { ph: 7, dissolvedOxygenMgL: 5, temperatureC: 20 } },
  { id: 'w2', location: 'Newer water', date: '2026-01-01T12:00:00Z', quality: 'good', measurements: { ph: 8, dissolvedOxygenMgL: 8, temperatureC: 21 } },
]
const oil: OilSpillDetection[] = [
  { id: 'o1', location: 'Oil location', date: '2026-01-01T12:00:00Z', confidence: 0.75, status: 'potential' },
]
const alerts: EnvironmentalAlert[] = [
  { id: 'a1', title: 'Older alert', severity: 'info', source: 'Monitor', date: '2025-01-01T12:00:00Z', description: 'Earlier event', active: true },
  { id: 'a2', title: 'Newer alert', severity: 'critical', source: 'Monitor', date: '2026-01-01T12:00:00Z', description: 'Recent event', active: true },
]
const headings = ['Summary statistics', 'Cliff jumping locations', 'Water quality observations', 'Potential oil spill detections', 'Recent environmental alerts']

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
  Object.assign(service.dashboardFlags, { useMockSpots: false, useMockWaterQuality: true, useMockOilSpills: true, useMockAlerts: true })
  service.getDashboardStats.mockResolvedValue(stats)
  service.getFeaturedSpots.mockResolvedValue(spots)
  service.getWaterQualityObservations.mockResolvedValue(water)
  service.getOilSpillDetections.mockResolvedValue(oil)
  service.getRecentAlerts.mockResolvedValue(alerts)
})

afterEach(cleanup)

describe('dashboard', () => {
  it('shows loading independently in every section until its request completes', async () => {
    let resolveSpots!: (value: Spot[]) => void
    service.getFeaturedSpots.mockReturnValue(new Promise<Spot[]>((resolve) => { resolveSpots = resolve }))
    renderDashboard()
    for (const heading of headings) expect(section(heading).getByText('Loading...')).toBeVisible()
    expect(await screen.findByText('Newer water')).toBeVisible()
    expect(section('Cliff jumping locations').getByText('Loading...')).toBeVisible()
    resolveSpots(spots)
    expect(await screen.findByText('Cala Alpha')).toBeVisible()
  })

  it('shows each empty collection without hiding populated sections', async () => {
    service.getFeaturedSpots.mockResolvedValue([])
    service.getWaterQualityObservations.mockResolvedValue([])
    service.getOilSpillDetections.mockResolvedValue([])
    service.getRecentAlerts.mockResolvedValue([])
    renderDashboard()
    await waitFor(() => {
      for (const heading of headings.slice(1)) expect(section(heading).getByText('No data available.')).toBeVisible()
    })
    expect(section(headings[0]).queryByText('No data available.')).not.toBeInTheDocument()
  })

  it.each([
    ['Summary statistics', 'getDashboardStats', stats],
    ['Cliff jumping locations', 'getFeaturedSpots', spots],
    ['Water quality observations', 'getWaterQualityObservations', water],
    ['Potential oil spill detections', 'getOilSpillDetections', oil],
    ['Recent environmental alerts', 'getRecentAlerts', alerts],
  ] as const)('isolates an error and retries only %s', async (heading, method, result) => {
    service[method].mockRejectedValueOnce(new Error('offline')).mockResolvedValue(result)
    const interaction = userEvent.setup()
    renderDashboard()
    expect(await section(heading).findByText('Unable to load data.')).toBeVisible()
    const otherHeading = heading === headings[1] ? headings[2] : headings[1]
    expect(await section(otherHeading).findByText(heading === headings[1] ? 'Newer water' : 'Cala Alpha')).toBeVisible()
    const calls = Object.fromEntries(Object.entries(service).filter(([, value]) => typeof value === 'function').map(([key, value]) => [key, value.mock.calls.length]))
    await interaction.click(section(heading).getByRole('button', { name: 'Retry' }))
    await waitFor(() => expect(section(heading).queryByText('Unable to load data.')).not.toBeInTheDocument())
    expect(service[method]).toHaveBeenCalledTimes(calls[method] + 1)
    for (const [key, count] of Object.entries(calls)) {
      if (key !== method) expect(service[key as keyof typeof service]).toHaveBeenCalledTimes(count)
    }
  })

  it('identifies sample data from flags and per-statistic sources', async () => {
    renderDashboard()
    await screen.findByText('Cala Alpha')
    expect(section(headings[0]).getAllByText(/sample/i).length).toBeGreaterThan(0)
    expect(section(headings[1]).queryByText(/sample/i)).not.toBeInTheDocument()
    for (const heading of headings.slice(2)) expect(section(heading).getAllByText(/sample/i).length).toBeGreaterThan(0)
  })

  it('provides links to the relevant pages', async () => {
    renderDashboard()
    await screen.findByText('Cala Alpha')
    const hrefs = screen.getAllByRole('link').map((link) => link.getAttribute('href'))
    expect(hrefs).toEqual(expect.arrayContaining(['/spots', '/water-quality', '/oil-spill']))
  })

  it('presents alerts newest first with readable quality and severity', async () => {
    renderDashboard()
    await screen.findByText('Newer alert')
    const waterSection = section(headings[2])
    const alertSection = section(headings[4])
    expect(alertSection.getByText('Newer alert').compareDocumentPosition(alertSection.getByText('Older alert')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(waterSection.getByText(/good/i)).toBeVisible()
    expect(waterSection.getByText(/poor/i)).toBeVisible()
    expect(alertSection.getByText(/severity: critical/i)).toBeVisible()
    expect(alertSection.getByText(/severity: info/i)).toBeVisible()
    expect(section(headings[3]).getByText(/confidence: 75%/i)).toBeVisible()
  })
})