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
    bySafety: Record<Safety, number>
}