import rawKnownSpots from '@/data/known_spots.json'
import type { Issue, Safety } from '@/api/types'

export type KnownSpotCategory = 'jump' | 'dws' | 'unverified'

export interface MatchedPipelineSpot {
    spot_id: number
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

export const knownSpots = rawKnownSpots as KnownSpot[]
