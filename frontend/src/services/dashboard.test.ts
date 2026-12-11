import { afterEach, describe, expect, it, vi } from 'vitest'
import { getSpots } from '@/api/spots'
import { getFeaturedSpots, getDashboardStats } from './dashboard'
import type { SpotCollection } from '@/api/types'

vi.mock('@/api/spots', () => ({ getSpots: vi.fn() }))

afterEach(() => vi.resetAllMocks())

const collection: SpotCollection = {
    type: 'FeatureCollection',
    features: [
        { type: 'Feature', id: 7, geometry: { type: 'Point', coordinates: [3, 39] }, properties: { id: 7, area: 'east_coast', source_id: 7, safety: 'caution', difficulty: 3, height_m: 8 } },
        { type: 'Feature', id: 8, geometry: { type: 'Point', coordinates: [4, 40] }, properties: { id: 8, area: 'east_coast', source_id: 8, safety: 'promising', difficulty: 2, height_m: 5 } },
        { type: 'Feature', id: 9, geometry: { type: 'Point', coordinates: [5, 41] }, properties: { id: 9, area: 'east_coast', source_id: 9, safety: 'caution', difficulty: 4, height_m: 10 } },
    ],
}

describe('dashboard services', () => {
    it('maps backend spots and forwards the abort signal', async () => {
        vi.mocked(getSpots).mockResolvedValue(collection)
        const signal = new AbortController().signal
        expect(await getFeaturedSpots(signal)).toEqual([
            { id: 7, location: [3, 39], safety: 'caution', difficulty: 3, heightM: 8, name: null, imageUrl: null },
            { id: 8, location: [4, 40], safety: 'promising', difficulty: 2, heightM: 5, name: null, imageUrl: null },
            { id: 9, location: [5, 41], safety: 'caution', difficulty: 4, heightM: 10, name: null, imageUrl: null },
        ])
        expect(getSpots).toHaveBeenCalledWith({}, signal)
    })

    it('counts all real spots by verdict, including zero counts', async () => {
        vi.mocked(getSpots).mockResolvedValue(collection)
        const signal = new AbortController().signal
        expect(await getDashboardStats(signal)).toEqual({ totalSpots: 3, bySafety: { promising: 1, caution: 2, unsafe: 0 } })
        expect(getSpots).toHaveBeenCalledWith({}, signal)
    })

    it('returns empty real data rather than sample content', async () => {
        vi.mocked(getSpots).mockResolvedValue({ type: 'FeatureCollection', features: [] })
        expect(await getFeaturedSpots()).toEqual([])
        expect(await getDashboardStats()).toEqual({ totalSpots: 0, bySafety: { promising: 0, caution: 0, unsafe: 0 } })
    })

    it.each([getDashboardStats, getFeaturedSpots])('propagates backend errors and aborts', async (load) => {
        vi.mocked(getSpots).mockRejectedValueOnce(new Error('offline'))
        await expect(load()).rejects.toThrow('offline')
        const controller = new AbortController()
        controller.abort()
        vi.mocked(getSpots).mockRejectedValueOnce(new DOMException('Aborted', 'AbortError'))
        await expect(load(controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
        expect(getSpots).toHaveBeenLastCalledWith({}, controller.signal)
    })
})