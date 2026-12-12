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
// real-spot markers are covered in known-spots-map.test.tsx; here only the pipeline spots are counted
vi.mock('../src/data/knownSpots', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/data/knownSpots')>()),
  knownSpots: [],
}))
vi.mock('react-leaflet', () => {
  const map = { fitBounds: vi.fn(), invalidateSize: vi.fn(), getContainer: () => document.body }
  const MapContainer = ({ children }: { children: ReactNode }) => <div data-testid="map">{children}</div>
  const Marker = ({ children, center }: { children: ReactNode, center: number[] }) =>
    <div data-testid="marker" data-position={JSON.stringify(center)}>{children}</div>
  const Popup = ({ children }: { children: ReactNode }) => <div>{children}</div>
  const LayersControl = Object.assign(({ children }: { children: ReactNode }) => <div data-testid="layers">{children}</div>, { Overlay: Popup })
  const ImageOverlay = ({ url, bounds, opacity }: { url: string, bounds: unknown, opacity?: number }) =>
    <div data-testid="image-overlay" data-url={url} data-bounds={JSON.stringify(bounds)} data-opacity={String(opacity ?? '')} />
  const TileLayer = ({ url, attribution }: { url: string, attribution: string }) => <div data-testid="tiles" data-url={url} data-attribution={attribution} />
  return { MapContainer, Marker, CircleMarker: Marker, Popup, LayersControl, ImageOverlay, TileLayer, useMap: () => map }
})

const manifest = {
  version: 1,
  crs: 'EPSG:4326',
  layers: [
    {
      id: 'estimated_depth',
      name: 'Estimated Water Depth (m)',
      url: 'layers/estimated_depth.png',
      bounds: [[39.482038, 3.274543], [39.513421, 3.322812]],
      legend: {
        type: 'gradient',
        unit: 'm',
        min: 0,
        max: 20,
        stops: [
          { value: 0, color: '#ffffd9', label: '0 m' },
          { value: 10, color: '#40b5c4', label: '10 m' },
          { value: 20, color: '#081d58', label: '20 m' },
        ],
      },
    },
    {
      id: 'seabed_type',
      name: 'Seabed Habitat Type',
      url: 'layers/seabed_type.png',
      bounds: [[39.488216, 3.290719], [39.506264, 3.302422]],
      legend: {
        type: 'categorical',
        items: [
          { code: 1, color: '#f3e6a8', label: 'Sand' },
          { code: 3, color: '#2e7d32', label: 'Posidonia' },
        ],
      },
    },
  ],
}

const spots: SpotCollection = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 1, geometry: { type: 'Point', coordinates: [3.1, 39.1] }, properties: { id: 1, area: 'east_coast', source_id: 1, safety: 'promising', difficulty: 1, height_m: 3 } },
    { type: 'Feature', id: 2, geometry: { type: 'Point', coordinates: [3.2, 39.2] }, properties: { id: 2, area: 'east_coast', source_id: 2, safety: 'caution', difficulty: 3, height_m: 7 } },
    { type: 'Feature', id: 3, geometry: { type: 'Point', coordinates: [3.3, 39.3] }, properties: { id: 3, area: 'east_coast', source_id: 3, safety: 'unsafe', difficulty: 5, height_m: 12 } },
  ],
}

function renderMap() {
  return render(<MemoryRouter><MapExplorerPage /></MemoryRouter>)
}

beforeEach(async () => {
  vi.resetAllMocks()
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
  await i18n.changeLanguage('en')
  api.getSpots.mockResolvedValue(spots)
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })


// The map's corner menus are custom dropdowns: open one by its button, then click the option with that value.
async function pick(user: ReturnType<typeof userEvent.setup>, menu: string, value: string) {
  await user.click(screen.getByRole('button', { name: new RegExp(`^${menu}:`) }))
  const option = within(screen.getByRole('listbox', { name: menu })).getAllByRole('option').find((item) => item.getAttribute('data-value') === value)
  if (!option) throw new Error(`no option ${value} in ${menu}`)
  await user.click(option)
}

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
    // the safety filters reset to unchecked; the "Known real spots" toggle is a display option and stays on
    const filters = screen.getAllByRole('checkbox').filter((checkbox) => checkbox !== screen.getByRole('checkbox', { name: 'Known real spots' }))
    expect(filters.every((checkbox) => !(checkbox as HTMLInputElement).checked)).toBe(true)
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

  it('loads layers.json, toggles one ImageOverlay at a time, and updates the dynamic legend', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => manifest }))
    const user = userEvent.setup()
    renderMap()
    await screen.findAllByTestId('marker')

    await screen.findByRole('button', { name: 'Map layers: No overlay' })
    expect(screen.queryByTestId('image-overlay')).not.toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: 'Overlay legend' })).not.toBeInTheDocument()

    await pick(user, 'Map layers', 'estimated_depth')
    const overlays = screen.getAllByTestId('image-overlay')
    expect(overlays).toHaveLength(1)
    expect(overlays[0]).toHaveAttribute('data-url', '/gis-prototype/layers/estimated_depth.png')
    expect(overlays[0]).toHaveAttribute('data-bounds', JSON.stringify(manifest.layers[0].bounds))
    expect(overlays[0]).toHaveAttribute('data-opacity', '0.75')

    const legend = screen.getByRole('complementary', { name: 'Overlay legend' })
    expect(within(legend).getByText('Estimated water depth')).toBeVisible()
    expect(within(legend).getByText('0 m')).toBeVisible()
    expect(within(legend).getByText('20 m')).toBeVisible()

    await pick(user, 'Map layers', 'seabed_type')
    const nextOverlays = screen.getAllByTestId('image-overlay')
    expect(nextOverlays).toHaveLength(1)
    expect(nextOverlays[0]).toHaveAttribute('data-url', '/gis-prototype/layers/seabed_type.png')
    expect(within(legend).getByText('Seabed habitat type')).toBeVisible()
    expect(within(legend).getByText('Posidonia')).toBeVisible()

    await user.click(within(legend).getByRole('button', { name: 'Hide overlay' }))
    expect(screen.queryByTestId('image-overlay')).not.toBeInTheDocument()
    expect(screen.queryByRole('complementary', { name: 'Overlay legend' })).not.toBeInTheDocument()
  })

  it('shows every area of a layer from a version 2 layers.json, with one legend and one switcher entry', async () => {
    const east = { area: 'east_coast', url: 'layers/estimated_depth.png', bounds: [[39.47, 3.28], [39.5063, 3.39]] }
    const porto = { area: 'porto_cristo', url: 'layers/porto_cristo/estimated_depth.png', bounds: [[39.5063, 3.29], [39.57, 3.39]] }
    const v2 = {
      version: 2,
      crs: 'EPSG:4326',
      layers: [
        { id: 'estimated_depth', name: 'Estimated Water Depth (m)', legend: manifest.layers[0].legend, images: [east, porto] },
        // an image without valid bounds is dropped; a layer left without images is not offered
        { id: 'seabed_type', name: 'Seabed Habitat Type', legend: manifest.layers[1].legend, images: [{ area: 'porto_cristo', url: 'x.png', bounds: [[1, 2]] }] },
        { id: 'turbidity', name: 'Water Turbidity (FNU)', legend: manifest.layers[0].legend, images: [{ ...porto, url: 'https://tiles.example.org/turbidity.png' }, { url: 7, bounds: porto.bounds }] },
      ],
    }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => v2 }))
    const user = userEvent.setup()
    renderMap()
    await screen.findAllByTestId('marker')

    await user.click(await screen.findByRole('button', { name: /^Map layers:/ }))
    expect(within(screen.getByRole('listbox', { name: 'Map layers' })).getAllByRole('option').map((option) => option.getAttribute('data-value'))).toEqual(['', 'estimated_depth', 'turbidity'])
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    await pick(user, 'Map layers', 'estimated_depth')
    const overlays = screen.getAllByTestId('image-overlay')
    expect(overlays.map((overlay) => overlay.getAttribute('data-url'))).toEqual([
      '/gis-prototype/layers/estimated_depth.png',
      '/gis-prototype/layers/porto_cristo/estimated_depth.png',
    ])
    expect(overlays.map((overlay) => overlay.getAttribute('data-bounds'))).toEqual([JSON.stringify(east.bounds), JSON.stringify(porto.bounds)])
    expect(overlays.every((overlay) => overlay.getAttribute('data-opacity') === '0.75')).toBe(true)
    expect(screen.getAllByRole('complementary', { name: 'Overlay legend' })).toHaveLength(1)

    await pick(user, 'Map layers', 'turbidity')
    const next = screen.getAllByTestId('image-overlay')
    expect(next).toHaveLength(1)
    expect(next[0]).toHaveAttribute('data-url', 'https://tiles.example.org/turbidity.png')
  })

  it('defaults to satellite and switches to OpenStreetMap with attribution', async () => {
    const user = userEvent.setup()
    renderMap()
    await screen.findAllByTestId('marker')
    expect(screen.getByRole('button', { name: 'Basemap: Satellite' })).toBeInTheDocument()
    expect(screen.getByTestId('tiles')).toHaveAttribute('data-url', expect.stringContaining('World_Imagery'))
    expect(screen.getByTestId('tiles')).toHaveAttribute('data-attribution', expect.stringContaining('Esri'))
    await pick(user, 'Basemap', 'osm')
    expect(screen.getByRole('button', { name: /^Basemap: OpenStreetMap/ })).toBeInTheDocument()
    expect(screen.getByTestId('tiles')).toHaveAttribute('data-url', expect.stringContaining('openstreetmap.org'))
    expect(screen.getByTestId('tiles')).toHaveAttribute('data-attribution', expect.stringContaining('OpenStreetMap'))
  })

  it('opens a map menu from the keyboard, moves with the arrows and picks with Enter', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => manifest }))
    const user = userEvent.setup()
    renderMap()
    const button = await screen.findByRole('button', { name: 'Map layers: No overlay' })
    button.focus()
    await user.keyboard('{ArrowDown}')
    const list = screen.getByRole('listbox', { name: 'Map layers' })
    expect(within(list).getByRole('option', { selected: true })).toHaveFocus()
    await user.keyboard('{ArrowDown}{Enter}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(screen.getAllByTestId('image-overlay')[0]).toHaveAttribute('data-url', '/gis-prototype/layers/estimated_depth.png')
    expect(button).toHaveFocus()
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