import type { Safety } from '@/api/types'

export type GradientLegendStop = {
    value: number
    color: string
    label: string
}

export type GradientLegend = {
    type: 'gradient'
    unit: string
    min: number
    max: number
    stops: GradientLegendStop[]
}

export type CategoricalLegendItem = {
    code: number
    color: string
    label: string
}

export type CategoricalLegend = {
    type: 'categorical'
    items: CategoricalLegendItem[]
}

export type LayerLegend = GradientLegend | CategoricalLegend

export type MapBounds = [[number, number], [number, number]]

// One picture of a layer, for one area (gis/scripts/export_layers.py cuts each area's picture at its border).
export type LayerImage = {
    area?: string
    url: string
    bounds: MapBounds
}

export type MapLayer = {
    id: string
    name: string
    images: LayerImage[]
    legend: LayerLegend
}

// layers.json: version 2 lists images per layer; version 1 (one area) has url and bounds on the layer itself.
type ManifestLayer = {
    id?: unknown
    name?: unknown
    legend?: LayerLegend
    images?: unknown
    url?: unknown
    bounds?: unknown
}

export type LayerManifest = {
    version: number
    crs: string
    layers: ManifestLayer[]
}

export const PROTOTYPE_BASE_PATH = '/gis-prototype'
export const LAYERS_MANIFEST_URL = `${PROTOTYPE_BASE_PATH}/layers/layers.json`
export const OVERLAY_OPACITY = 0.75
export const ACTIVE_MAP_LAYER_STORAGE_KEY = 'divespot.active-map-layer'

export function getSavedMapLayerId(): string {
    try {
        return typeof window === 'undefined' ? '' : window.localStorage.getItem(ACTIVE_MAP_LAYER_STORAGE_KEY) ?? ''
    } catch {
        return ''
    }
}

export function saveMapLayerId(layerId: string): void {
    try {
        if (typeof window === 'undefined') return
        if (layerId) window.localStorage.setItem(ACTIVE_MAP_LAYER_STORAGE_KEY, layerId)
        else window.localStorage.removeItem(ACTIVE_MAP_LAYER_STORAGE_KEY)
    } catch {
        // The map and spot sheet still work when browser storage is unavailable.
    }
}

export const SEABED_CODE_KEYS: Record<number, string> = {
    1: 'seabed.sand',
    2: 'seabed.sand_posidonia',
    3: 'seabed.posidonia',
    4: 'seabed.cymodocea_sand',
    5: 'seabed.rock_algae',
    6: 'seabed.rock_algae_posidonia',
    9: 'seabed.other',
}

export const safetyColors: Record<Safety, string> = { promising: '#15803d', caution: '#b45309', unsafe: '#b91c1c' }

function isValidBounds(bounds: unknown): bounds is MapBounds {
    return Array.isArray(bounds)
        && bounds.length === 2
        && bounds.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every((n) => typeof n === 'number' && Number.isFinite(n)))
}

function resolveLayerUrl(rawUrl: string): string {
    if (/^(https?:)?\//.test(rawUrl)) return rawUrl
    return `${PROTOTYPE_BASE_PATH}/${rawUrl.replace(/^\/+/, '')}`
}

function layerImages(layer: ManifestLayer): LayerImage[] {
    const raw: unknown[] = Array.isArray(layer.images) ? layer.images : [{ url: layer.url, bounds: layer.bounds }]
    return raw
        .filter((image): image is LayerImage =>
            Boolean(image)
            && typeof (image as LayerImage).url === 'string'
            && isValidBounds((image as LayerImage).bounds))
        .map((image) => ({ ...image, url: resolveLayerUrl(image.url) }))
}

export async function loadMapLayers(signal?: AbortSignal): Promise<MapLayer[]> {
    if (typeof fetch !== 'function') return []
    try {
        const response = await fetch(LAYERS_MANIFEST_URL, { signal })
        if (!response || !response.ok) return []
        const data = (await response.json()) as Partial<LayerManifest>
        if (!Array.isArray(data?.layers)) return []
        return data.layers
            .filter((layer) =>
                Boolean(layer)
                && typeof layer.id === 'string'
                && typeof layer.name === 'string'
                && Boolean(layer.legend)
                && (layer.legend?.type === 'gradient' || layer.legend?.type === 'categorical'))
            .map((layer) => ({
                id: layer.id as string,
                name: layer.name as string,
                legend: layer.legend as LayerLegend,
                images: layerImages(layer),
            }))
            .filter((layer) => layer.images.length > 0)
    } catch {
        return []
    }
}
