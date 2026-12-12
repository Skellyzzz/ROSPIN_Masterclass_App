import rawKnownSpots from '@/data/known_spots.json'
import type { Issue, Safety } from '@/api/types'

export type KnownSpotCategory = 'jump' | 'dws' | 'unverified'

export interface MatchedPipelineSpot {
    spot_id: number // the pipeline's number (a spot's source_id), not the database id
    area?: string // the area spot_id belongs to; KNOWN_SPOTS_DEFAULT_AREA when missing
    distance_m: number
    within_30_50m: boolean
    safety: Safety
    safety_txt: string
    height_m: number
    depth_est_m: number | null
    depth_cal_m: number | null
    min_depth_req_m: number | null
    issue_codes: Issue[]
}

export interface KnownSpot {
    id: string
    name: string
    lat: number
    lon: number
    evidence: string
    category: KnownSpotCategory
    point_type: string
    confidence: 'high' | 'medium' | 'low'
    lidar_tile: string | null
    tile_status: string | null
    dist_to_coastline_m: number | null
    in_test_area_lidar: boolean
    pipeline_spots_within_150m: number | null
    pipeline_nearest_m: number | null
    matched_pipeline_spot: MatchedPipelineSpot | null
    note: string
    sources: string[]
    estimated_height_m: string
    access_and_hazards: string
    legal_status: string
    photo_page_url: string | null
    direct_photo_url?: string | null
}

// JSON imports type issue values as optional keys, which TypeScript won't compare to Record<string, number>
export const knownSpots = rawKnownSpots as unknown as KnownSpot[]

// Matches come from gis/scripts/match_known_spots.py (every area); older entries without an area are east_coast.
// source_id is only unique within an area: always match on area + source_id, never on the database id.
export const KNOWN_SPOTS_DEFAULT_AREA = 'east_coast'

export function pipelineKey(area: string, sourceId: number): string {
    return `${area}:${sourceId}`
}

export function knownSpotKey(spot: KnownSpot): string | null {
    const match = spot.matched_pipeline_spot
    return match ? pipelineKey(match.area ?? KNOWN_SPOTS_DEFAULT_AREA, match.spot_id) : null
}

// The known spot matched to an app spot, if any.
export function findKnownSpot(
    area: string | undefined, sourceId: number | null | undefined, spots: KnownSpot[] = knownSpots,
): KnownSpot | undefined {
    if (!area || sourceId == null) return undefined
    const key = pipelineKey(area, sourceId)
    return spots.find((spot) => knownSpotKey(spot) === key)
}
