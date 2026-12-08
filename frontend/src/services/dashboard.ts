import { getSpots } from '@/api/spots'
import * as mocks from '@/mocks/dashboard'
import { dashboardFlags } from './dashboardConfig'
import type { DashboardStats, EnvironmentalAlert, OilSpillDetection, Spot, WaterQualityObservation } from '@/types/dashboard'

export { dashboardFlags } from './dashboardConfig'
export type { DashboardStats, EnvironmentalAlert, OilSpillDetection, Spot, WaterQualityObservation } from '@/types/dashboard'

export async function getFeaturedSpots(signal?: AbortSignal): Promise<Spot[]> {
    if (dashboardFlags.useMockSpots) return mocks.getFeaturedSpots(signal)
    const collection = await getSpots({}, signal)
    return collection.features.map(({ id, geometry, properties }) => ({
        id,
        location: geometry.coordinates,
        safety: properties.safety,
        difficulty: properties.difficulty,
        heightM: properties.height_m,
        name: null,
        imageUrl: null,
    }))
}

export async function getDashboardStats(signal?: AbortSignal): Promise<DashboardStats> {
    const spotsSource = dashboardFlags.useMockSpots ? 'mock' : 'real'
    const [spots, water, oil, alerts] = await Promise.all([
        getFeaturedSpots(signal), getWaterQualityObservations(signal), getOilSpillDetections(signal), getRecentAlerts(signal),
    ])
    return {
        totalSpots: spots.length,
        waterQualityObservations: water.length,
        potentialOilSpillDetections: oil.filter((item) => item.status === 'potential').length,
        activeAlerts: alerts.filter((item) => item.active).length,
        sources: {
            totalSpots: spotsSource,
            waterQualityObservations: dashboardFlags.useMockWaterQuality ? 'mock' : 'real',
            potentialOilSpillDetections: dashboardFlags.useMockOilSpills ? 'mock' : 'real',
            activeAlerts: dashboardFlags.useMockAlerts ? 'mock' : 'real',
        },
    }
}

export async function getWaterQualityObservations(signal?: AbortSignal): Promise<WaterQualityObservation[]> {
    if (!dashboardFlags.useMockWaterQuality) throw new Error('Dashboard water quality API is not available')
    return mocks.getWaterQualityObservations(signal)
}

export async function getOilSpillDetections(signal?: AbortSignal): Promise<OilSpillDetection[]> {
    if (!dashboardFlags.useMockOilSpills) throw new Error('Dashboard oil spill API is not available')
    return mocks.getOilSpillDetections(signal)
}

export async function getRecentAlerts(signal?: AbortSignal): Promise<EnvironmentalAlert[]> {
    if (!dashboardFlags.useMockAlerts) throw new Error('Dashboard alerts API is not available')
    return mocks.getRecentAlerts(signal)
}