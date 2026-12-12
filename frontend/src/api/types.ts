// Shapes of the backend's responses; keep in step with backend/app/schemas/spot.py.
// Text values are codes (e.g. seabed "sand"); translate them with i18n, see src/i18n/locales/.

export type Safety = 'promising' | 'caution' | 'unsafe'
export type Severity = 'danger' | 'warning' | 'info'
export type LonLat = [number, number]

// ---------------------------------------------------------------- GET /api/spots (map)
export interface SpotFeature {
    type: 'Feature'
    id: number
    geometry: { type: 'Point'; coordinates: LonLat }
    properties: {
        id: number
        area: string // e.g. "east_coast"
        source_id: number | null // the pipeline's number, unique within an area
        safety: Safety
        difficulty: number // 1 beginner .. 5 extreme
        height_m: number
    }
}

export interface SpotCollection {
    type: 'FeatureCollection'
    features: SpotFeature[]
}

export interface SpotFilters {
    area?: string // only spots of this area, e.g. "east_coast"
    bbox?: [minLon: number, minLat: number, maxLon: number, maxLat: number]
    safety?: Safety[]
    difficultyMax?: number
    heightMin?: number
    heightMax?: number
}

// ---------------------------------------------------------------- GET /api/spots/{id} (spot sheet)
export interface Issue {
    code: string // e.g. "rocks_at_entry"; translation key issues.<code>
    severity: Severity
    values: Record<string, number> // fill the translated sentence, e.g. { area_m2: 16 }
}

export interface MonthConditions {
    calm: number | null // % of days calm enough to jump
    rough: number | null // % of rough days
    sst: number | null // sea temperature, deg C
    foam: number | null // % of satellite scenes with foam
    turb: number | null // median turbidity
}

export interface SpotDetail {
    id: number
    area: string // e.g. "east_coast"
    source_id: number | null // the pipeline's number; the 3D prototype links to a spot by it
    safety: Safety
    difficulty: number
    location: LonLat // where you jump from
    landing: LonLat // where you hit the water
    issues: Issue[]
    jump: {
        height_m: number
        clearance_m: number | null
        face_angle_deg: number | null
        run_up_m: number | null
        ledge_h_m: number | null
        crevasse_behind: boolean
    }
    water: {
        min_depth_req_m: number | null
        depth_est_m: number | null
        depth_cal_m: number | null
        depth_uncertainty_m?: number | null
        seabed: string | null // translation key seabed.<code>
        bottom_visibility: string | null // translation key bottom.<code>
        turbidity_fnu: number | null
        chl_mg_m3: number | null
    }
    entry_hazards: {
        rocks_landing_m2: number | null
        ortho_rock_out_m2: number | null
        ortho_rock_base_m2: number | null
        ortho_foam_pct: number | null
    }
    exit: {
        type: string | null // translation key exit.<code>
        distance_m: number | null
        swim_route: { type: 'LineString'; coordinates: LonLat[] } | null
    }
    exposure: {
        level: string | null // translation key exposure.<code>
        facing_deg: number | null
        open_deg: number | null // 0 = closed, 360 = open all round
        open_from_deg: number | null
        open_to_deg: number | null
        open_mask: string | null
        summer_calm_days_pct: number | null
    }
    access: {
        walk_from_parking_m: number | null
        off_trail_m: number | null
    }
    months: Record<string, MonthConditions> // "1" = January
    best_months: number[]
}

export type SpotLayerId = 'estimated_depth' | 'turbidity' | 'foam_frequency' | 'seabed_type' | 'wave_exposure' | 'sentinel2'
export type SpotChatMessage = { role: 'user' | 'assistant'; content: string }
export interface SpotLayerChatResponse { reply: string; layer_id: SpotLayerId }
