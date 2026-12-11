import { apiGet } from '@/api/client'
import type { SpotCollection, SpotDetail, SpotFilters } from '@/api/types'

/** All spots for the map (GeoJSON points), optionally filtered. Filters combine with AND. */
export function getSpots(filters: SpotFilters = {}, signal?: AbortSignal): Promise<SpotCollection> {
    return apiGet<SpotCollection>(
        '/api/spots',
        {
            area: filters.area,
            bbox: filters.bbox?.join(','),
            safety: filters.safety?.length ? filters.safety.join(',') : undefined,
            difficulty_max: filters.difficultyMax,
            height_min: filters.heightMin,
            height_max: filters.heightMax,
        },
        signal,
    )
}

/** Everything about one spot, for its sheet. Throws ApiError with status 404 if it does not exist. */
export function getSpot(id: number, signal?: AbortSignal): Promise<SpotDetail> {
    return apiGet<SpotDetail>(`/api/spots/${id}`, {}, signal)
}
