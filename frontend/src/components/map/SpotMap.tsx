import { useEffect, useState } from 'react'
import { latLngBounds } from 'leaflet'
import { CircleMarker, ImageOverlay, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import 'leaflet/dist/leaflet.css'

import type { SpotFeature } from '@/api/types'
import { ACTIVE_MAP_LAYER_STORAGE_KEY, getSavedMapLayerId, loadMapLayers, OVERLAY_OPACITY, safetyColors, saveMapLayerId, SEABED_CODE_KEYS, type MapLayer } from '@/components/map/mapLayers'
import { PAGES } from '@/pages'

function MapViewport({ spots }: { spots: SpotFeature[] }) {
    const map = useMap()
    useEffect(() => {
        const points = spots.map((spot) => spot.geometry.coordinates)
            .filter(([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
            .map(([lon, lat]) => [lat, lon] as [number, number])
        if (points.length) map.fitBounds(latLngBounds(points), { padding: [30, 30], maxZoom: 14 })
    }, [map, spots])
    useEffect(() => {
        if (typeof ResizeObserver === 'undefined') return
        const observer = new ResizeObserver(() => map.invalidateSize())
        observer.observe(map.getContainer())
        return () => observer.disconnect()
    }, [map])
    return null
}

function LayerLegendCard({ layer, onClose }: { layer: MapLayer; onClose: () => void }) {
    const { t } = useTranslation()
    const layerTitle = t(`map.layerNames.${layer.id}`, { defaultValue: layer.name })
    const legend = layer.legend

    return (
        <aside
            aria-label={t('map.layerLegend')}
            className="pointer-events-auto absolute bottom-3 right-2 z-[500] w-60 max-w-[calc(100%-1rem)] rounded-lg border border-white/15 bg-slate-900/90 p-3 text-xs text-white shadow-lg backdrop-blur-sm"
            onClick={(event) => event.stopPropagation()}
            onMouseDown={(event) => event.stopPropagation()}
        >
            <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                    <div className="font-semibold leading-tight">{layerTitle}</div>
                    {legend.type === 'gradient' && <div className="text-[11px] text-slate-300">{legend.unit}</div>}
                </div>
                <button
                    type="button"
                    aria-label={t('map.hideLayer')}
                    className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-white/20 text-slate-200 hover:bg-white/10"
                    onClick={onClose}
                >
                    ×
                </button>
            </div>

            {legend.type === 'gradient' ? (
                <div>
                    <div
                        className="h-3 w-full rounded border border-white/20"
                        style={{ backgroundImage: `linear-gradient(to right, ${legend.stops.map((stop) => stop.color).join(', ')})` }}
                    />
                    <div className="mt-1 flex justify-between text-[11px] text-slate-200">
                        <span>{legend.stops[0]?.label ?? `${legend.min} ${legend.unit}`}</span>
                        {legend.stops.length >= 3 && (
                            <span>{legend.stops[Math.floor(legend.stops.length / 2)].label}</span>
                        )}
                        <span>{legend.stops[legend.stops.length - 1]?.label ?? `${legend.max} ${legend.unit}`}</span>
                    </div>
                </div>
            ) : (
                <ul className="space-y-1">
                    {legend.items.map((item) => {
                        const key = SEABED_CODE_KEYS[item.code]
                        const label = key ? t(key, { defaultValue: item.label }) : item.label
                        return (
                            <li key={item.code} className="flex items-center gap-2">
                                <span
                                    aria-hidden="true"
                                    className="h-3 w-3 shrink-0 rounded-sm border border-white/30"
                                    style={{ backgroundColor: item.color }}
                                />
                                <span className="leading-tight text-slate-100">{label}</span>
                            </li>
                        )
                    })}
                </ul>
            )}
        </aside>
    )
}

export default function SpotMap({ spots, allSpots }: { spots: SpotFeature[]; allSpots: SpotFeature[] }) {
    const { t } = useTranslation()
    const [basemap, setBasemap] = useState<'satellite' | 'osm'>('satellite')
    const [layers, setLayers] = useState<MapLayer[]>([])
    const [activeLayerId, setActiveLayerId] = useState(getSavedMapLayerId)

    useEffect(() => {
        const controller = new AbortController()
        loadMapLayers(controller.signal).then((loaded) => {
            if (!controller.signal.aborted) setLayers(loaded)
        })
        return () => controller.abort()
    }, [])

    useEffect(() => {
        function syncLayer(event: StorageEvent) {
            if (event.key === ACTIVE_MAP_LAYER_STORAGE_KEY) setActiveLayerId(event.newValue ?? '')
        }
        window.addEventListener('storage', syncLayer)
        return () => window.removeEventListener('storage', syncLayer)
    }, [])

    function selectLayer(layerId: string) {
        setActiveLayerId(layerId)
        saveMapLayerId(layerId)
    }

    const activeLayer = layers.find((layer) => layer.id === activeLayerId) ?? null

    return (
        <MapContainer center={[39.7, 2.9]} zoom={9} className="h-full w-full" scrollWheelZoom>
            <div
                className="pointer-events-auto absolute right-2 top-2 z-[500] flex max-w-[calc(100%-3.5rem)] flex-wrap justify-end gap-2"
                onClick={(event) => event.stopPropagation()}
                onMouseDown={(event) => event.stopPropagation()}
            >
                {layers.length > 0 && (
                    <label data-testid="layers" className="rounded bg-white p-2 text-sm text-slate-900 shadow">
                        <span className="sr-only">{t('map.layers')}</span>
                        <select
                            aria-label={t('map.layers')}
                            className="min-h-11 max-w-full"
                            value={activeLayerId}
                            onChange={(event) => selectLayer(event.target.value)}
                        >
                            <option value="">{t('map.layerNone')}</option>
                            {layers.map((layer) => (
                                <option key={layer.id} value={layer.id}>
                                    {t(`map.layerNames.${layer.id}`, { defaultValue: layer.name })}
                                </option>
                            ))}
                        </select>
                    </label>
                )}
                <label className="rounded bg-white p-2 text-sm text-slate-900 shadow">
                    <span className="sr-only">{t('map.basemap')}</span>
                    <select
                        aria-label={t('map.basemap')}
                        className="min-h-11 max-w-full"
                        value={basemap}
                        onChange={(event) => setBasemap(event.target.value as 'satellite' | 'osm')}
                    >
                        <option value="satellite">{t('map.satellite')}</option>
                        <option value="osm">{t('map.openStreetMap')}</option>
                    </select>
                </label>
            </div>
            {basemap === 'satellite'
                ? <TileLayer key="satellite" url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" attribution="Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community" />
                : <TileLayer key="osm" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />}
            {activeLayer && (
                <ImageOverlay
                    key={activeLayer.id}
                    url={activeLayer.url}
                    bounds={activeLayer.bounds}
                    opacity={OVERLAY_OPACITY}
                    zIndex={250}
                />
            )}
            <MapViewport spots={allSpots} />
            {spots.filter(({ geometry }) => {
                const [lon, lat] = geometry.coordinates
                return Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
            }).map((spot) => {
                const [lon, lat] = spot.geometry.coordinates
                const { safety, difficulty, height_m } = spot.properties
                return <CircleMarker key={spot.id} center={[lat, lon]} radius={8} pathOptions={{ color: '#fff', weight: 2, fillColor: safetyColors[safety], fillOpacity: 0.9 }}>
                    <Popup>
                        <div className="text-slate-900">
                            <strong>{t('map.spot', { id: spot.id })}</strong>
                            <div>{t(`safety.${safety}`)}</div>
                            <div>{t(`difficulty.${difficulty}`)}</div>
                            <div>{t('map.heightValue', { height: height_m })}</div>
                            <Link className="inline-flex min-h-11 items-center" to={`${PAGES.spot}?id=${encodeURIComponent(spot.id)}`}>{t('map.details')}</Link>
                        </div>
                    </Popup>
                </CircleMarker>
            })}
            {activeLayer && <LayerLegendCard layer={activeLayer} onClose={() => setActiveLayerId('')} />}
        </MapContainer>
    )
}
