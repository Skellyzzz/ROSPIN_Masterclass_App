// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { SpotCollection } from '../src/api/types'
import MapExplorerPage from '../src/components/pages/MapExplorerPage'
import i18n from '../src/i18n'

const api = vi.hoisted(() => ({ getSpots: vi.fn() }))
vi.mock('../src/api/spots', () => api)
vi.mock('react-leaflet', () => {
  const map = { fitBounds: vi.fn(), invalidateSize: vi.fn(), getContainer: () => document.body }
  const MapContainer = ({ children }: { children: ReactNode }) => <div data-testid="map">{children}</div>
  const Marker = ({ children, center }: { children: ReactNode, center: number[] }) =>
    <div data-testid="marker" data-position={JSON.stringify(center)}>{children}</div>
  const Popup = ({ children }: { children: ReactNode }) => <div>{children}</div>
  const LayersControl = Object.assign(({ children }: { children: ReactNode }) => <div data-testid="layers">{children}</div>, { Overlay: Popup })
  const TileLayer = ({ url, attribution }: { url: string, attribution: string }) => <div data-testid="tiles" data-url={url} data-attribution={attribution} />
  return { MapContainer, Marker, CircleMarker: Marker, Popup, LayersControl, TileLayer, useMap: () => map }
})

const spots: SpotCollection = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 1, geometry: { type: 'Point', coordinates: [3.1, 39.1] }, properties: { id: 1, safety: 'promising', difficulty: 1, height_m: 3 } },
    { type: 'Feature', id: 2, geometry: { type: 'Point', coordinates: [3.2, 39.2] }, properties: { id: 2, safety: 'caution', difficulty: 3, height_m: 7 } },
    { type: 'Feature', id: 3, geometry: { type: 'Point', coordinates: [3.3, 39.3] }, properties: { id: 3, safety: 'unsafe', difficulty: 5, height_m: 12 } },
  ],
}

function renderMap() {
  return render(<MemoryRouter><MapExplorerPage /></MemoryRouter>)
}

beforeEach(async () => {
  vi.resetAllMocks()
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  await i18n.changeLanguage('en')
  api.getSpots.mockResolvedValue(spots)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('map explorer', () => {
  it('renders a marker at each spot and links its popup to the spot', async () => {
    renderMap()
    const markers = await screen.findAllByTestId('marker')
    expect(markers).toHaveLength(3)
    for (const [index, marker] of markers.entries()) {
      const feature = spots.features[index]
      expect(marker).toHaveAttribute('data-position', JSON.stringify([...feature.geometry.coordinates].reverse()))
      expect(within(marker).getByRole('link', { name: /view spot details/i })).toHaveAttribute('href', `/spot?id=${feature.id}`)
    }
    expect(screen.getByText('3 of 3 spots shown')).toBeVisible()
  })

  it('filters by safety, difficulty and height, updates the count and resets', async () => {
    const user = userEvent.setup()
    renderMap()
    await screen.findAllByTestId('marker')
    await user.click(screen.getByRole('button', { name: 'Filters' }))
    expect(screen.getByLabelText('Minimum height (m)')).toHaveValue(0)
    expect(screen.getByLabelText('Maximum difficulty')).toHaveValue('')
    expect(screen.getAllByRole('checkbox').every((checkbox) => !(checkbox as HTMLInputElement).checked)).toBe(true)
    await user.click(screen.getByRole('checkbox', { name: /caution/i }))
    expect(screen.getAllByTestId('marker')).toHaveLength(1)
    await user.click(screen.getByRole('checkbox', { name: /caution/i }))
    await user.selectOptions(screen.getByLabelText('Maximum difficulty'), '3')
    expect(screen.getAllByTestId('marker')).toHaveLength(2)
    await user.clear(screen.getByLabelText('Minimum height (m)'))
    await user.type(screen.getByLabelText('Minimum height (m)'), '5')
    expect(screen.getAllByTestId('marker')).toHaveLength(1)
    expect(screen.getByTestId('marker')).toHaveAttribute('data-position', '[39.2,3.2]')
    await user.click(screen.getByRole('checkbox', { name: /caution/i }))
    expect(screen.getByText('1 of 3 spots shown')).toBeVisible()
    expect(screen.getAllByTestId('marker')).toHaveLength(1)
    expect(screen.getByTestId('marker')).toHaveAttribute('data-position', '[39.2,3.2]')
    await user.click(screen.getByRole('button', { name: 'Reset filters' }))
    expect(screen.getByText('3 of 3 spots shown')).toBeVisible()
    expect(screen.getAllByTestId('marker')).toHaveLength(3)
    expect(screen.getByRole('checkbox', { name: /caution/i })).not.toBeChecked()
    expect(screen.getByLabelText('Maximum difficulty')).toHaveValue('')
    expect(screen.getByLabelText('Minimum height (m)')).toHaveValue(0)
  })

  it('shows an empty state when filters exclude all loaded spots', async () => {
    const user = userEvent.setup()
    renderMap()
    await screen.findAllByTestId('marker')
    await user.click(screen.getByRole('button', { name: 'Filters' }))
    await user.clear(screen.getByLabelText('Minimum height (m)'))
    await user.type(screen.getByLabelText('Minimum height (m)'), '20')
    expect(screen.getByText('0 of 3 spots shown')).toBeVisible()
    expect(screen.getByText('No spots match these filters.')).toBeVisible()
    expect(screen.queryAllByTestId('marker')).toHaveLength(0)
  })

  it('shows loading and then an empty result', async () => {
    let resolve!: (value: SpotCollection) => void
    api.getSpots.mockReturnValue(new Promise<SpotCollection>((done) => { resolve = done }))
    renderMap()
    expect(screen.getByText(/loading/i)).toBeVisible()
    await act(async () => resolve({ type: 'FeatureCollection', features: [] }))
    expect(await screen.findByText('No spots available yet')).toBeVisible()
    expect(screen.getByText('0 of 0 spots shown')).toBeVisible()
    expect(screen.queryByText('No spots match these filters.')).not.toBeInTheDocument()
    expect(screen.queryAllByTestId('marker')).toHaveLength(0)
  })

  it('shows an error and retries the request', async () => {
    api.getSpots.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(spots)
    const user = userEvent.setup()
    renderMap()
    const retry = await screen.findByRole('button', { name: 'Retry' })
    expect(screen.getByRole('alert')).toHaveTextContent('offline')
    await user.click(retry)
    expect(await screen.findAllByTestId('marker')).toHaveLength(3)
    expect(api.getSpots).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument()
  })

  it('hides the layer controls when no layers are configured', async () => {
    renderMap()
    await screen.findAllByTestId('marker')
    expect(screen.queryByText('Map layers')).not.toBeInTheDocument()
    expect(screen.queryByTestId('layers')).not.toBeInTheDocument()
  })

  it('defaults to satellite and switches to OpenStreetMap with attribution', async () => {
    const user = userEvent.setup()
    renderMap()
    await screen.findAllByTestId('marker')
    expect(screen.getByLabelText('Basemap')).toHaveValue('satellite')
    expect(screen.getByTestId('tiles')).toHaveAttribute('data-url', expect.stringContaining('World_Imagery'))
    expect(screen.getByTestId('tiles')).toHaveAttribute('data-attribution', expect.stringContaining('Esri'))
    await user.selectOptions(screen.getByLabelText('Basemap'), 'osm')
    expect(screen.getByTestId('tiles')).toHaveAttribute('data-url', expect.stringContaining('openstreetmap.org'))
    expect(screen.getByTestId('tiles')).toHaveAttribute('data-attribution', expect.stringContaining('OpenStreetMap'))
  })

  it('cancels the outstanding request when unmounted', async () => {
    let resolve!: (value: SpotCollection) => void
    api.getSpots.mockReturnValue(new Promise<SpotCollection>((done) => { resolve = done }))
    const { unmount } = renderMap()
    await waitFor(() => expect(api.getSpots).toHaveBeenCalled())
    const signal = api.getSpots.mock.calls[0][1] as AbortSignal
    expect(signal.aborted).toBe(false)
    unmount()
    expect(signal.aborted).toBe(true)
    await act(async () => resolve(spots))
    expect(screen.queryAllByTestId('marker')).toHaveLength(0)
  })
})