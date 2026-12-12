// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../src/api/client'
import type { SpotDetail } from '../src/api/types'
import SpotDetailPage from '../src/components/pages/SpotDetailPage'
import i18n from '../src/i18n'

const api = vi.hoisted(() => ({ getSpot: vi.fn() }))
vi.mock('../src/api/spots', () => api)

// AI assistant: behind VITE_AI_CHAT_ENABLED (off by default) and only for a signed-in user
const ai = vi.hoisted(() => ({ enabled: false, user: null as null | { id: number } }))
vi.mock('../src/config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/config')>()
  return { config: new Proxy(actual.config, { get: (target, key) => key === 'aiChatEnabled' ? ai.enabled : Reflect.get(target, key) }) }
})
vi.mock('../src/auth/AuthContext', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/auth/AuthContext')>(),
  useCurrentUser: () => ai.user,
}))
vi.mock('../src/components/map/mapLayers', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/components/map/mapLayers')>(),
  loadMapLayers: () => Promise.resolve([]),
}))

const spot: SpotDetail = {
  id: 42,
  area: 'east_coast',
  source_id: 7,
  safety: 'promising',
  difficulty: 2,
  location: [3.1, 39.1],
  landing: [3.2, 39.2],
  issues: [],
  jump: { height_m: 8, clearance_m: 2, face_angle_deg: 90, run_up_m: 3, ledge_h_m: 1, crevasse_behind: false },
  water: { min_depth_req_m: 4, depth_est_m: 6, depth_cal_m: 5, seabed: 'sand', bottom_visibility: null, turbidity_fnu: 1, chl_mg_m3: 2 },
  entry_hazards: { rocks_landing_m2: 0, ortho_rock_out_m2: 0, ortho_rock_base_m2: 0, ortho_foam_pct: 0 },
  exit: { type: null, distance_m: 20, swim_route: null },
  exposure: { level: null, facing_deg: 90, open_deg: 180, open_from_deg: 0, open_to_deg: 180, open_mask: null, summer_calm_days_pct: 70 },
  access: { walk_from_parking_m: 100, off_trail_m: 20 },
  months: { '1': { calm: 50, rough: 20, sst: 18, foam: 5, turb: 1 } },
  best_months: [1],
}

function renderSpot(path = '/spot?id=42') {
  return render(<MemoryRouter initialEntries={[path]}><SpotDetailPage /></MemoryRouter>)
}

beforeEach(async () => {
  vi.resetAllMocks()
  ai.enabled = false
  ai.user = null
  await i18n.changeLanguage('en')
  api.getSpot.mockResolvedValue(spot)
})

afterEach(cleanup)

describe('spot detail', () => {
  it.each([
    ['hidden by default, even when signed in', false, { id: 1 }, false],
    ['shown when enabled and signed in', true, { id: 1 }, true],
    ['hidden for a signed-out visitor, even when enabled', true, null, false],
  ])('AI assistant: %s', async (_name, enabled, user, shown) => {
    ai.enabled = enabled
    ai.user = user
    renderSpot()
    expect(await screen.findByRole('tab', { name: 'Jump' })).toBeVisible()
    const chat = screen.queryByRole('heading', { name: 'AI spot assistant' })
    if (shown) expect(chat).toBeInTheDocument()
    else expect(chat).not.toBeInTheDocument()
  })

  // Cala Varques' main ledge is matched to east_coast pipeline spot 13; database ids differ per database
  it.each([
    ['east_coast spot 13 under any database id', { id: 977, area: 'east_coast', source_id: 13 }, true],
    ['porto_cristo spot with the same source_id', { id: 13, area: 'porto_cristo', source_id: 13 }, false],
    ['east_coast spot whose database id is 13', { id: 13, area: 'east_coast', source_id: 7 }, false],
  ])('known-spot card: %s', async (_name, ids, shown) => {
    api.getSpot.mockResolvedValue({ ...spot, ...ids })
    renderSpot(`/spot?id=${ids.id}`)
    expect(await screen.findByRole('tab', { name: 'Jump' })).toBeVisible()
    const card = screen.queryByText('Cala Varques - Main Jump Ledge (North Wall)')
    if (shown) expect(card).toBeInTheDocument()
    else expect(card).not.toBeInTheDocument()
  })

  it.each(['/spot', '/spot?id=', '/spot?id=abc', '/spot?id=-1', '/spot?id=1.5'])
    ('rejects a missing or invalid ID at %s without requesting a spot', (path) => {
      renderSpot(path)
      expect(screen.getByText('Spot ID is missing or invalid.')).toBeVisible()
      expect(api.getSpot).not.toHaveBeenCalled()
    })

  it('shows loading until the spot arrives', async () => {
    let resolve!: (value: SpotDetail) => void
    api.getSpot.mockReturnValue(new Promise<SpotDetail>((done) => { resolve = done }))
    renderSpot()
    expect(screen.getByText(/loading/i)).toBeVisible()
    expect(api.getSpot).toHaveBeenCalledWith(42, expect.any(AbortSignal))
    await act(async () => resolve(spot))
    expect(await screen.findByRole('tab', { name: 'Jump' })).toBeVisible()
    expect(screen.getByRole('tab', { name: '3D view' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('tab')[0]).toHaveAccessibleName('3D view')
    expect(screen.getByTitle('3D spot prototype').compareDocumentPosition(screen.getByText('Main reasons')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('shows a not-found message for a 404', async () => {
    api.getSpot.mockRejectedValue(new ApiError('Not found', 404))
    renderSpot()
    expect(await screen.findByText('Spot not found.')).toBeVisible()
    expect(screen.queryByText('Unable to load spot.')).not.toBeInTheDocument()
  })

  it('shows an error and retries the same spot successfully', async () => {
    api.getSpot.mockRejectedValueOnce(new ApiError('Offline', null)).mockResolvedValueOnce(spot)
    const user = userEvent.setup()
    renderSpot()
    expect(await screen.findByText('Unable to load spot.')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('tab', { name: 'Jump' })).toBeVisible()
    expect(screen.queryByText('Unable to load spot.')).not.toBeInTheDocument()
    expect(api.getSpot).toHaveBeenCalledTimes(2)
    expect(api.getSpot).toHaveBeenLastCalledWith(42, expect.any(AbortSignal))
  })

  it('switches tabs and displays the 3D prototype for this spot', async () => {
    const user = userEvent.setup()
    renderSpot()
    const jump = await screen.findByRole('tab', { name: 'Jump' })
    expect(screen.getByRole('tab', { name: '3D view' })).toHaveAttribute('aria-selected', 'true')
    await user.click(jump)
    expect(jump).toHaveAttribute('aria-selected', 'true')
    for (const name of ['Water', 'Exit & swim', 'Conditions', '3D view']) {
      const tab = screen.getByRole('tab', { name })
      await user.click(tab)
      expect(tab).toHaveAttribute('aria-selected', 'true')
      expect(jump).toHaveAttribute('aria-selected', 'false')
    }
    expect(screen.getByTitle('3D spot prototype')).toHaveAttribute('src', '/gis-prototype/index.html#punct-7')
    await user.click(jump)
    expect(jump).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: '3D view' })).toHaveAttribute('aria-selected', 'false')
  })

  it('links the 3D prototype by the pipeline number, not the database id', async () => {
    renderSpot()
    expect(await screen.findByTitle('3D spot prototype')).toHaveAttribute('src', '/gis-prototype/index.html#punct-7')
    expect(screen.queryByText('Select the spot on the prototype map to open its 3D view.')).not.toBeInTheDocument()
  })

  it('opens the prototype without a link when the spot has no pipeline number', async () => {
    api.getSpot.mockResolvedValue({ ...spot, source_id: null })
    renderSpot()
    expect(await screen.findByTitle('3D spot prototype')).toHaveAttribute('src', '/gis-prototype/index.html')
    expect(screen.getByText('Select the spot on the prototype map to open its 3D view.')).toBeInTheDocument()
  })

  it('shows the block-edge exit warning with its LiDAR source', async () => {
    api.getSpot.mockResolvedValue({ ...spot, issues: [{ code: 'exit_may_be_farther', severity: 'warning', values: {} }] })
    renderSpot()
    const item = await screen.findByText(/The way out may be farther than shown/)
    expect(item).toHaveTextContent('the search reached the edge of the analysed area')
    expect(item).toHaveTextContent('LiDAR PNOA 2024')
  })

  it('supports keyboard navigation between tabs', async () => {
    const user = userEvent.setup()
    renderSpot()
    const jump = await screen.findByRole('tab', { name: 'Jump' })
    jump.focus()
    await user.keyboard('{Home}')
    expect(screen.getByRole('tab', { name: '3D view' })).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(jump).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    const water = screen.getByRole('tab', { name: 'Water' })
    expect(water).toHaveFocus()
    await user.keyboard('{Enter}')
    expect(water).toHaveAttribute('aria-selected', 'true')
    expect(jump).toHaveAttribute('aria-selected', 'false')
  })

  it('aborts an outstanding request on unmount', async () => {
    let resolve!: (value: SpotDetail) => void
    api.getSpot.mockReturnValue(new Promise<SpotDetail>((done) => { resolve = done }))
    const { unmount } = renderSpot()
    await waitFor(() => expect(api.getSpot).toHaveBeenCalled())
    const signal = api.getSpot.mock.calls[0][1] as AbortSignal
    expect(signal).toBeInstanceOf(AbortSignal)
    expect(signal.aborted).toBe(false)
    unmount()
    expect(signal.aborted).toBe(true)
    await act(async () => resolve(spot))
    expect(screen.queryByRole('tab', { name: 'Jump' })).not.toBeInTheDocument()
  })
})