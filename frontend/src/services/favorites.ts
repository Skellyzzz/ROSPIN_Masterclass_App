import { getSpots } from '@/api/spots'
import type { SpotFeature } from '@/api/types'

export async function getDemoFavorites(signal?: AbortSignal): Promise<SpotFeature[]> {
    const { features } = await getSpots({}, signal)
    return features.slice(0, 12)
}