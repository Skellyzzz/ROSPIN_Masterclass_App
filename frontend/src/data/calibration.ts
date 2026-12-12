import rawReport from '@/data/calibration_report.json'

// ICESat-2 depth calibration, one report per area (see the _note in calibration_report.json).

export interface DepthBinMetrics {
    n: number
    rmse: number
    bias: number
}

export interface ModelMetrics {
    n: number
    rmse_cv: number
    mae_cv: number
    bias_cv: number
    r2_cv: number
    by_depth: Record<string, DepthBinMetrics>
    coef: number[]
}

export interface SceneCalibration {
    date: string
    best: 'stumpf' | 'stumpf2' | 'lyzenga'
    u_shallow_m: number
    used_for_depth?: boolean
    stumpf: ModelMetrics
    stumpf2: ModelMetrics
    lyzenga: ModelMetrics
}

export interface CalibrationSummary {
    depthUncertaintyM: number
    samples: number
    tracks: string[]
    opticallyDeepDepthRangeM: [number, number] | null
    darkBottomDepthRangeM: [number, number] | null
    scenes: SceneCalibration[]
}

type RawReport = {
    depth_uncertainty_m?: number
    samples: number
    tracks: string[]
    optically_deep_icesat2_depth_p5_p50: [number, number] | null
    dark_bottom_icesat2_depth_p5_p50: [number, number] | null
    [date: string]: unknown
}

const FALLBACK_UNCERTAINTY_M = 2

const round1 = (value: number) => Math.round(value * 10) / 10

function summarize(report: RawReport): CalibrationSummary {
    const scenes = Object.keys(report).filter((key) => /^\d{8}$/.test(key)).sort()
        .map((date) => ({ date, ...(report[date] as Omit<SceneCalibration, 'date'>) }))
    const used = scenes.filter((scene) => scene.used_for_depth !== false)
    const mean = used.length ? round1(used.reduce((sum, scene) => sum + scene.u_shallow_m, 0) / used.length) : FALLBACK_UNCERTAINTY_M
    return {
        depthUncertaintyM: typeof report.depth_uncertainty_m === 'number' ? report.depth_uncertainty_m : mean,
        samples: report.samples,
        tracks: report.tracks,
        opticallyDeepDepthRangeM: report.optically_deep_icesat2_depth_p5_p50,
        darkBottomDepthRangeM: report.dark_bottom_icesat2_depth_p5_p50,
        scenes,
    }
}

const areas = (rawReport as unknown as { areas: Record<string, RawReport> }).areas

export const calibrationByArea: Record<string, CalibrationSummary> = Object.fromEntries(
    Object.entries(areas).map(([area, report]) => [area, summarize(report)]),
)

const all = Object.values(calibrationByArea)

// All areas together: the largest (most cautious) uncertainty, every sample, each ICESat-2 track once.
export const calibrationSummary: CalibrationSummary = {
    depthUncertaintyM: all.length ? Math.max(...all.map((area) => area.depthUncertaintyM)) : FALLBACK_UNCERTAINTY_M,
    samples: all.reduce((sum, area) => sum + area.samples, 0),
    tracks: [...new Set(all.flatMap((area) => area.tracks))].sort(),
    opticallyDeepDepthRangeM: null,
    darkBottomDepthRangeM: null,
    scenes: [],
}

// The calibration of one area; unknown areas get the combined summary.
export function calibrationFor(area: string | null | undefined): CalibrationSummary {
    return (area && calibrationByArea[area]) || calibrationSummary
}
