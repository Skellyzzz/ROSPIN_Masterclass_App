import { getSpots } from '@/api/spots'
import { getPreferences, type Level, type Preferences } from '@/api/preferences'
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

/** Highest difficulty (1 beginner .. 5 extreme) suggested for each experience level. */
export const LEVEL_MAX_DIFFICULTY: Record<Level, number> = { beginner: 2, intermediate: 3, advanced: 5 }
const SAFETY_ORDER = { promising: 0, caution: 1, unsafe: 2 } as const

/** True when the user set at least one preference that can filter spots (walking distance cannot: no data). */
export function hasPreferences(preferences: Preferences | null): preferences is Preferences {
    return !!preferences && (preferences.level !== null || preferences.max_height_m !== null)
}

/** The spots that fit the preferences, safest first, then easiest, then highest. Unsafe spots are never
 * recommended. Without preferences: every spot, in the API's order. */
export function recommend(spots: Spot[], preferences: Preferences | null): Spot[] {
    if (!hasPreferences(preferences)) return spots
    const maxDifficulty = preferences.level ? LEVEL_MAX_DIFFICULTY[preferences.level] : Infinity
    const maxHeight = preferences.max_height_m ?? Infinity
    return spots
        .filter((spot) => spot.safety !== 'unsafe' && spot.difficulty <= maxDifficulty && spot.heightM <= maxHeight)
        .sort((a, b) => SAFETY_ORDER[a.safety] - SAFETY_ORDER[b.safety] || a.difficulty - b.difficulty || b.heightM - a.heightM || a.id - b.id)
}

export interface Recommendations {
    preferences: Preferences | null // null: none saved, or they could not be loaded
    spots: Spot[]
}

/** The dashboard's spot list: recommendations when the user has preferences, otherwise all spots. */
export async function getRecommendations(signal?: AbortSignal): Promise<Recommendations> {
    const [spots, preferences] = await Promise.all([
        getFeaturedSpots(signal),
        getPreferences(signal).catch(() => null), // preferences are optional: never break the list for them
    ])
    return { preferences: hasPreferences(preferences) ? preferences : null, spots: recommend(spots, preferences) }
}
