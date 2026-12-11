// @vitest-environment jsdom
// Known spots name an east_coast pipeline number (source_id). Database ids differ per database, and
// porto_cristo spots carry their own source_ids, so every link must resolve area + source_id.
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { SpotFeature } from '../src/api/types'
import SpotMap from '../src/components/map/SpotMap'
import HowItWorksPage from '../src/components/pages/HowItWorksPage'
import i18n from '../src/i18n'

const api = vi.hoisted(() => ({ getSpots: vi.fn() }))
vi.mock('../src/api/spots', () => api)
vi.mock('react-leaflet', () => {
  const map = { fitBounds: vi.fn(), invalidateSize: vi.fn(), getContainer: () => document.body }
  const MapContainer = ({ children }: { children: ReactNode }) => <div data-testid="map">{children}</div>
  const Marker = ({ children }: { children?: ReactNode }) => <div data-testid="marker">{children}</div>
  const Popup = ({ children }: { children: ReactNode }) => <div>{children}</div>
  const LayersControl = Object.assign(({ children }: { children: ReactNode }) => <div>{children}</div>, { Overlay: Popup })
  const Empty = () => null
  return { MapContainer, Marker, CircleMarker: Marker, Popup, LayersControl, ImageOverlay: Empty, TileLayer: Empty, useMap: () => map }
})

const CALA_VARQUES = 'Cala Varques - Main Jump Ledge (North Wall)'

function feature(id: number, area: string, source_id: number, lon: number): SpotFeature {
  return { type: 'Feature', id, geometry: { type: 'Point', coordinates: [lon, 39.5] },
    properties: { id, area, source_id, safety: 'caution', difficulty: 3, height_m: 9 } }
}

// east_coast spot 13 (Cala Varques' match) sits at database id 977; a porto_cristo spot happens to have
// database id 13 and another one source_id 13
const spots = [feature(977, 'east_coast', 13, 3.29), feature(13, 'porto_cristo', 100013, 3.33), feature(500, 'porto_cristo', 13, 3.34)]

beforeEach(async () => {
  vi.resetAllMocks()
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }))
  await i18n.changeLanguage('en')
  api.getSpots.mockImplementation(async ({ area }: { area?: string }) =>
    ({ type: 'FeatureCollection', features: spots.filter((s) => !area || s.properties.area === area) }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('known spots resolve to the right east_coast spot', () => {
  it('map: the Cala Varques card joins east_coast spot 13 and its Details link opens database id 977', () => {
    render(<MemoryRouter><SpotMap spots={spots} allSpots={spots} /></MemoryRouter>)
    const card = screen.getByRole('heading', { name: CALA_VARQUES })
    const popup = card.closest('div.max-w-72') as HTMLElement
    expect(within(popup).getByRole('link', { name: /details/i })).toHaveAttribute('href', '/spot?id=977')
    expect(screen.getAllByRole('heading', { name: CALA_VARQUES })).toHaveLength(1)
    // the porto_cristo spots keep their plain popups and links
    for (const id of [13, 500]) expect(document.querySelector(`a[href="/spot?id=${id}"]`)).not.toBeNull()
    // and no popup shows Cala Varques next to a porto_cristo spot link
    for (const id of [13, 500]) expect(within(document.querySelector(`a[href="/spot?id=${id}"]`)!.parentElement as HTMLElement).queryByText(CALA_VARQUES)).toBeNull()
  })

  it('how it works: the table links each match to the database id of its east_coast spot', async () => {
    render(<MemoryRouter><HowItWorksPage /></MemoryRouter>)
    const row = screen.getByText(CALA_VARQUES).closest('tr') as HTMLElement
    expect(await within(row).findByRole('link', { name: /977/ })).toHaveAttribute('href', '/spot?id=977')
    expect(api.getSpots).toHaveBeenCalledWith({ area: 'east_coast' }, expect.any(AbortSignal))
    expect(document.querySelector('a[href="/spot?id=13"]')).toBeNull()
    expect(document.querySelector('a[href="/spot?id=500"]')).toBeNull()
  })
})
