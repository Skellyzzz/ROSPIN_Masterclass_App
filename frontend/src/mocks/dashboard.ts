import { dashboardFlags } from '@/services/dashboardConfig'
import type { DashboardStats, EnvironmentalAlert, OilSpillDetection, Spot, WaterQualityObservation } from '@/types/dashboard'

// Sample records only; none represent real observations.
const spots: Spot[] = [{ id: 1, location: [3.3, 39.5], safety: 'promising', difficulty: 2, heightM: 5, name: null, imageUrl: null }]
const observations: WaterQualityObservation[] = [{ id: 'example-water', location: 'Example location', date: '2026-01-01T12:00:00Z', quality: 'good', measurements: { ph: 7.5, dissolvedOxygenMgL: 8, temperatureC: 20 } }]
const detections: OilSpillDetection[] = [{ id: 'example-spill', location: 'Example location', date: '2026-01-01T12:00:00Z', confidence: 0.75, status: 'potential' }]
const alerts: EnvironmentalAlert[] = [{ id: 'example-alert', title: 'Example alert', severity: 'warning', source: 'Sample data', date: '2026-01-01T12:00:00Z', description: 'Example environmental alert', active: true }]

function delayed<T>(value: T, signal?: AbortSignal): Promise<T> {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) { reject(signal.reason); return }
        const abort = () => { clearTimeout(timer); reject(signal?.reason) }
        const timer = setTimeout(() => {
            signal?.removeEventListener('abort', abort)
            resolve(structuredClone(value))
        }, dashboardFlags.mockLatencyMs)
        signal?.addEventListener('abort', abort, { once: true })
    })
}

export function getFeaturedSpots(signal?: AbortSignal): Promise<Spot[]> { return delayed(spots, signal) }
export function getWaterQualityObservations(signal?: AbortSignal): Promise<WaterQualityObservation[]> { return delayed(observations, signal) }
export function getOilSpillDetections(signal?: AbortSignal): Promise<OilSpillDetection[]> { return delayed(detections, signal) }
export function getRecentAlerts(signal?: AbortSignal): Promise<EnvironmentalAlert[]> { return delayed(alerts, signal) }
export function getDashboardStats(signal?: AbortSignal): Promise<DashboardStats> {
    return delayed({
        totalSpots: spots.length,
        waterQualityObservations: observations.length,
        potentialOilSpillDetections: detections.filter((item) => item.status === 'potential').length,
        activeAlerts: alerts.filter((item) => item.active).length,
        sources: { totalSpots: 'mock', waterQualityObservations: 'mock', potentialOilSpillDetections: 'mock', activeAlerts: 'mock' },
    }, signal)
}