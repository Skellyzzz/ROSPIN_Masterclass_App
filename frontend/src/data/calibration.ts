import rawReport from '@/data/calibration_report.json'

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
    stumpf: ModelMetrics
    stumpf2: ModelMetrics
    lyzenga: ModelMetrics
}

export interface CalibrationSummary {
    depthUncertaintyM: number
    samples: number
    tracks: string[]
    opticallyDeepDepthRangeM: [number, number]
    darkBottomDepthRangeM: [number, number]
    scenes: SceneCalibration[]
}

type RawReport = {
    depth_uncertainty_m?: number
    samples: number
    tracks: string[]
    optically_deep_icesat2_depth_p5_p50: [number, number]
    dark_bottom_icesat2_depth_p5_p50: [number, number]
    [date: string]: unknown
}

const report = rawReport as unknown as RawReport
const sceneDates = Object.keys(report).filter((key) => /^\d{8}$/.test(key)).sort()

const scenes: SceneCalibration[] = sceneDates.map((date) => {
    const entry = report[date] as Omit<SceneCalibration, 'date'>
    return { date, ...entry }
})

const computedMeanUncertainty = scenes.length
    ? Math.round((scenes.reduce((sum, scene) => sum + scene.u_shallow_m, 0) / scenes.length) * 10) / 10
    : 1.8

export const calibrationSummary: CalibrationSummary = {
    depthUncertaintyM: typeof report.depth_uncertainty_m === 'number' ? report.depth_uncertainty_m : computedMeanUncertainty,
    samples: report.samples,
    tracks: report.tracks,
    opticallyDeepDepthRangeM: report.optically_deep_icesat2_depth_p5_p50,
    darkBottomDepthRangeM: report.dark_bottom_icesat2_depth_p5_p50,
    scenes,
}
