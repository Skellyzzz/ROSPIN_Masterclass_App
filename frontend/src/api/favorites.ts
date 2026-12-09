import { apiAuthenticated, sessionToken as token } from '@/api/client'
import type { SpotCollection, SpotFeature } from '@/api/types'

/** The signed-in user's favourite spots, newest first (same shape as /api/spots). */
export async function getFavorites(signal?: AbortSignal): Promise<SpotFeature[]> {
    return (await apiAuthenticated<SpotCollection>('/api/favorites', 'GET', undefined, token(), signal)).features
}

export function addFavorite(spotId: number): Promise<void> {
    return apiAuthenticated('/api/favorites/' + encodeURIComponent(spotId), 'PUT', undefined, token())
}

export function removeFavorite(spotId: number): Promise<void> {
    return apiAuthenticated('/api/favorites/' + encodeURIComponent(spotId), 'DELETE', undefined, token())
}
