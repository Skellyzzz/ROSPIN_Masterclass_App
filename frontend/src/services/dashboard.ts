import { getSpots } from '@/api/spots'
import type { DashboardStats, Spot } from '@/types/dashboard'

export type { DashboardStats, Spot } from '@/types/dashboard'

export async function getFeaturedSpots(signal?: AbortSignal): Promise<Spot[]> {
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
    const spots = await getFeaturedSpots(signal)
    const bySafety: DashboardStats['bySafety'] = { promising: 0, caution: 0, unsafe: 0 }
    for (const spot of spots) bySafety[spot.safety]++
    return { totalSpots: spots.length, bySafety }
}