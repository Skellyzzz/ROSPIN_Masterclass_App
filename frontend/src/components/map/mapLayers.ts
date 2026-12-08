import type { LatLngBoundsExpression } from 'leaflet'
import type { Safety } from '@/api/types'

export type MapLayer = {
    id: string
    label: string
    imageUrl: string
    bounds: LatLngBoundsExpression
    legend: string
}

export const MAP_LAYERS: MapLayer[] = []
export const safetyColors: Record<Safety, string> = { promising: '#15803d', caution: '#b45309', unsafe: '#b91c1c' }