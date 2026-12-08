import type { LonLat, Safety } from '@/api/types'

export interface Spot {
    id: number
    location: LonLat
    safety: Safety
    difficulty: number
    heightM: number
    name: string | null
    imageUrl: string | null
}

export interface DashboardStats {
    totalSpots: number
    waterQualityObservations: number
    potentialOilSpillDetections: number
    activeAlerts: number
    sources: { totalSpots: 'real' | 'mock'; waterQualityObservations: 'real' | 'mock'; potentialOilSpillDetections: 'real' | 'mock'; activeAlerts: 'real' | 'mock' }
}

export interface WaterQualityObservation {
    id: string
    location: string
    date: string
    quality: 'good' | 'moderate' | 'poor'
    measurements: { ph: number | null; dissolvedOxygenMgL: number | null; temperatureC: number | null }
}

export interface OilSpillDetection {
    id: string
    location: string
    date: string
    confidence: number
    status: 'potential' | 'confirmed' | 'dismissed'
}

export interface EnvironmentalAlert {
    id: string
    title: string
    severity: 'info' | 'warning' | 'critical'
    source: string
    date: string
    description: string
    active: boolean
}