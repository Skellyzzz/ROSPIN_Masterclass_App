import { afterEach, describe, expect, it, vi } from 'vitest'
import { getSpots } from '@/api/spots'
import { dashboardFlags, getFeaturedSpots, getDashboardStats, getWaterQualityObservations, getOilSpillDetections, getRecentAlerts } from './dashboard'
import * as mocks from '@/mocks/dashboard'

vi.mock('@/api/spots', () => ({ getSpots: vi.fn() }))

afterEach(() => {
    dashboardFlags.useMockSpots = false
    dashboardFlags.useMockWaterQuality = true
    dashboardFlags.useMockOilSpills = true
    dashboardFlags.useMockAlerts = true
    dashboardFlags.mockLatencyMs = 300
    vi.useRealTimers()
    vi.resetAllMocks()
})

describe('dashboard services', () => {
    it('maps real spots and marks mixed-source counts', async () => {
        dashboardFlags.mockLatencyMs = 0
        vi.mocked(getSpots).mockResolvedValue({
            type: 'FeatureCollection',
            features: [{ type: 'Feature', id: 7, geometry: { type: 'Point', coordinates: [3, 39] }, properties: { id: 7, safety: 'caution', difficulty: 3, height_m: 8 } }],
        })
        const signal = new AbortController().signal
        expect(await getFeaturedSpots(signal)).toEqual([{ id: 7, location: [3, 39], safety: 'caution', difficulty: 3, heightM: 8, name: null, imageUrl: null }])
        expect(getSpots).toHaveBeenCalledWith({}, signal)
        expect(await getDashboardStats()).toEqual({ totalSpots: 1, waterQualityObservations: 1, potentialOilSpillDetections: 1, activeAlerts: 1, sources: { totalSpots: 'real', waterQualityObservations: 'mock', potentialOilSpillDetections: 'mock', activeAlerts: 'mock' } })
    })

    it('propagates backend errors', async () => {
        vi.mocked(getSpots).mockRejectedValue(new Error('offline'))
        await expect(getDashboardStats()).rejects.toThrow('offline')
    })

    it('delays mock results and returns independent copies and consistent counts', async () => {
        dashboardFlags.useMockSpots = true
        vi.useFakeTimers()
        const promise = getFeaturedSpots()
        let finished = false
        void promise.then(() => { finished = true })
        await vi.advanceTimersByTimeAsync(299)
        expect(finished).toBe(false)
        await vi.advanceTimersByTimeAsync(1)
        expect((await promise)).toHaveLength(1)
        const first = getRecentAlerts()
        await vi.runAllTimersAsync()
        ;(await first)[0].description = 'changed'
        const second = getRecentAlerts()
        await vi.runAllTimersAsync()
        expect((await second)[0].description).toBe('Example environmental alert')
        const stats = getDashboardStats()
        const mockStats = mocks.getDashboardStats()
        await vi.runAllTimersAsync()
        expect(await stats).toEqual(await mockStats)
    })

    it('rejects unavailable real endpoints', async () => {
        dashboardFlags.useMockWaterQuality = false
        dashboardFlags.useMockOilSpills = false
        dashboardFlags.useMockAlerts = false
        await expect(getWaterQualityObservations()).rejects.toThrow('not available')
        await expect(getOilSpillDetections()).rejects.toThrow('not available')
        await expect(getRecentAlerts()).rejects.toThrow('not available')
    })

    it('aborts every mock provider before and during latency', async () => {
        for (const fn of [mocks.getFeaturedSpots, mocks.getWaterQualityObservations, mocks.getOilSpillDetections, mocks.getRecentAlerts, mocks.getDashboardStats]) {
            const controller = new AbortController()
            const pending = fn(controller.signal)
            controller.abort()
            await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
            await expect(fn(controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
        }
    })
})