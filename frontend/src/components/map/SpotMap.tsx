import { useCallback, useEffect, useMemo, useState } from 'react'
import { Layers, Map as MapIcon } from 'lucide-react'
import { DomEvent, latLngBounds } from 'leaflet'
import { CircleMarker, ImageOverlay, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import 'leaflet/dist/leaflet.css'

import type { SpotFeature } from '@/api/types'
import { ACTIVE_MAP_LAYER_STORAGE_KEY, getSavedMapLayerId, loadMapLayers, OVERLAY_OPACITY, safetyColors, saveMapLayerId, SEABED_CODE_KEYS, type MapLayer } from '@/components/map/mapLayers'
import { knownSpotKey, knownSpots, pipelineKey, type KnownSpot, type KnownSpotCategory } from '@/data/knownSpots'
import { PAGES } from '@/pages'
import MapMenu from '@/components/map/MapMenu'

const knownCategoryColors: Record<KnownSpotCategory, string> = {
    jump: '#f59e0b',
    dws: '#38bdf8',
    unverified: '#94a3b8',
}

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

// A small preview of a layer's colours for the layer menu: its gradient, or its first few categories side by side.
function layerSwatch(layer: MapLayer): string {
    const legend = layer.legend
    if (legend.type === 'gradient') return `linear-gradient(to right, ${legend.stops.map((stop) => stop.color).join(', ')})`
    const colors = legend.items.slice(0, 4).map((item) => item.color)
    const step = 100 / colors.length
    return `linear-gradient(to right, ${colors.map((color, i) => `${color} ${i * step}% ${(i + 1) * step}%`).join(', ')})`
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

function KnownSpotDetails({ spot, pipelineSpot }: { spot: KnownSpot; pipelineSpot?: SpotFeature }) {
    const { t } = useTranslation()

    return (
        <div className="max-w-72 space-y-2 text-xs text-slate-900">
            <img
                src={spot.direct_photo_url || `/known-spots/${spot.id}.jpg`}
                alt={spot.name}
                referrerPolicy="no-referrer"
                className="h-32 w-full rounded object-cover"
                onError={(event) => { event.currentTarget.style.display = 'none' }}
            />
            <div>
                <span className="inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-900">
                    {t('map.knownSpotBadge')} · {t(`map.knownCategory.${spot.category}`)}
                </span>
                <h3 className="mt-1 text-sm font-bold leading-snug">{spot.name}</h3>
            </div>

            {pipelineSpot && spot.matched_pipeline_spot ? (
                <div className="rounded border border-emerald-300 bg-emerald-50 p-2 text-emerald-950">
                    <div className="font-semibold">
                        {t('map.knownMatched', {
                            id: pipelineSpot.id,
                            distance: spot.matched_pipeline_spot.distance_m,
                        })}
                    </div>
                    <div>
                        {t(`safety.${pipelineSpot.properties.safety}`)} · {t(`difficulty.${pipelineSpot.properties.difficulty}`)} · {t('map.heightValue', { height: pipelineSpot.properties.height_m })}
                    </div>
                    <Link
                        className="mt-1 inline-block font-semibold text-sky-700 underline"
                        to={`${PAGES.spot}?id=${encodeURIComponent(pipelineSpot.id)}`}
                    >
                        {t('map.details')}
                    </Link>
                </div>
            ) : (
                <>
                    {spot.estimated_height_m !== 'Unknown' && (
                        <div><strong>{t('map.knownHeight', { height: spot.estimated_height_m })}</strong></div>
                    )}
                    <div className="text-slate-600">{t('map.knownOutsideStrip')}</div>
                </>
            )}

            <p className="text-slate-700">{spot.note}</p>
            <div>
                <strong>{t('map.knownAccess')}:</strong> {spot.access_and_hazards}
            </div>
            <div className="flex flex-wrap gap-2.5 pt-0.5">
                {spot.sources.map((src, i) => (
                    <a key={src} href={src} target="_blank" rel="noreferrer" className="font-semibold text-sky-700 underline">
                        {t('map.knownSources')} {i + 1}
                    </a>
                ))}
                {spot.photo_page_url && (
                    <a href={spot.photo_page_url} target="_blank" rel="noreferrer" className="font-semibold text-sky-700 underline">
                        {t('map.knownPhoto')}
                    </a>
                )}
            </div>
        </div>
    )
}

function spotKey(spot: SpotFeature): string | null {
    const { area, source_id } = spot.properties
    return area && source_id != null ? pipelineKey(area, source_id) : null
}

export default function SpotMap({ spots, allSpots }: { spots: SpotFeature[]; allSpots: SpotFeature[] }) {
    const { t } = useTranslation()
    const [basemap, setBasemap] = useState<'satellite' | 'osm'>('satellite')
    // Scrolling the open layer list must not zoom the map underneath. A callback ref, because the map mounts
    // its children after this component's effects have run. (Only the wheel is blocked: Leaflet's click
    // blocker would also hide the clicks from React.)
    const controls = useCallback((element: HTMLDivElement | null) => {
        if (element) DomEvent.disableScrollPropagation(element)
    }, [])
    const [layers, setLayers] = useState<MapLayer[]>([])
    const [activeLayerId, setActiveLayerId] = useState(getSavedMapLayerId)
    const [showKnownSpots, setShowKnownSpots] = useState(true)

    useEffect(() => {
        const controller = new AbortController()
        loadMapLayers(controller.signal).then((loaded) => {
            if (!controller.signal.aborted) setLayers(loaded)
        })
        return () => controller.abort()
    }, [])

    // area + source_id -> known spot (source_id repeats across areas; the database id differs per database)
    const matchedByPipelineKey = useMemo(() => {
        const map = new Map<string, KnownSpot>()
        for (const ks of knownSpots) {
            const key = knownSpotKey(ks)
            if (key) map.set(key, ks)
        }
        return map
    }, [])

    // Spot-urile reale care coincid cu un spot din pipeline sunt contopite în markerul acestuia;
    // păstrăm markere separate doar pentru cele din afara zonei procesate.
    const standaloneKnownSpots = useMemo(() => {
        const allSpotKeys = new Set(allSpots.map((s) => spotKey(s)))
        return knownSpots.filter((ks) => {
            const key = knownSpotKey(ks)
            return !key || !allSpotKeys.has(key)
        })
    }, [allSpots])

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
                ref={controls}
                className="pointer-events-auto absolute right-2 top-2 z-[500] flex max-w-[calc(100%-3.5rem)] flex-wrap items-center justify-end gap-2"
                onClick={(event) => event.stopPropagation()}
                onMouseDown={(event) => event.stopPropagation()}
            >
                <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-white/15 bg-slate-900/90 px-3 text-sm font-semibold text-white shadow-lg shadow-black/40 backdrop-blur-sm transition-colors hover:bg-slate-800/95 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-aqua">
                    <input
                        type="checkbox"
                        checked={showKnownSpots}
                        onChange={(event) => setShowKnownSpots(event.target.checked)}
                        className="h-4 w-4 accent-amber-400"
                    />
                    <span className="inline-block h-3 w-3 rounded-full border-2 border-white/80 bg-amber-400" aria-hidden="true" />
                    <span>{t('map.showKnownSpots')}</span>
                </label>
                {layers.length > 0 && (
                    <MapMenu
                        testId="layers"
                        label={t('map.layers')}
                        icon={<Layers size={16} />}
                        value={activeLayerId}
                        onChange={selectLayer}
                        options={[
                            { value: '', label: t('map.layerNone') },
                            ...layers.map((layer) => ({
                                value: layer.id,
                                label: t(`map.layerNames.${layer.id}`, { defaultValue: layer.name }),
                                swatch: layerSwatch(layer),
                            })),
                        ]}
                    />
                )}
                <MapMenu
                    label={t('map.basemap')}
                    icon={<MapIcon size={16} />}
                    value={basemap}
                    onChange={(value) => setBasemap(value as 'satellite' | 'osm')}
                    options={[
                        { value: 'satellite', label: t('map.satellite') },
                        { value: 'osm', label: t('map.openStreetMap') },
                    ]}
                />
            </div>
            {basemap === 'satellite'
                ? <TileLayer key="satellite" url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" attribution="Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community" />
                : <TileLayer key="osm" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />}
            {activeLayer?.images.map((image) => (
                <ImageOverlay
                    key={`${activeLayer.id}:${image.url}`}
                    url={image.url}
                    bounds={image.bounds}
                    opacity={OVERLAY_OPACITY}
                    zIndex={250}
                />
            ))}
            <MapViewport spots={allSpots} />

            {/* Spot-urile din pipeline (cele care coincid cu un spot real sunt contopite într-un singur marker cu inel auriu) */}
            {spots.filter(({ geometry }) => {
                const [lon, lat] = geometry.coordinates
                return Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180
            }).map((spot) => {
                const [lon, lat] = spot.geometry.coordinates
                const { safety, difficulty, height_m } = spot.properties
                const matchedKnown = showKnownSpots ? matchedByPipelineKey.get(spotKey(spot) ?? '') : undefined

                return (
                    <span key={spot.id}>
                        {matchedKnown && (
                            <CircleMarker
                                center={[lat, lon]}
                                radius={14}
                                interactive={false}
                                pathOptions={{ color: '#facc15', weight: 3, fillColor: '#facc15', fillOpacity: 0.25 }}
                            />
                        )}
                        <CircleMarker
                            center={[lat, lon]}
                            radius={8}
                            pathOptions={{
                                color: matchedKnown ? '#facc15' : '#fff',
                                weight: matchedKnown ? 3 : 2,
                                fillColor: safetyColors[safety],
                                fillOpacity: 0.92,
                            }}
                        >
                            <Popup>
                                {matchedKnown ? (
                                    <KnownSpotDetails spot={matchedKnown} pipelineSpot={spot} />
                                ) : (
                                    <div className="text-slate-900">
                                        <strong>{t('map.spot', { id: spot.id })}</strong>
                                        <div>{t(`safety.${safety}`)}</div>
                                        <div>{t(`difficulty.${difficulty}`)}</div>
                                        <div>{t('map.heightValue', { height: height_m })}</div>
                                        <Link className="inline-flex min-h-11 items-center" to={`${PAGES.spot}?id=${encodeURIComponent(spot.id)}`}>{t('map.details')}</Link>
                                    </div>
                                )}
                            </Popup>
                        </CircleMarker>
                    </span>
                )
            })}

            {/* Spot-urile reale din afara fâșiei procesate */}
            {showKnownSpots && standaloneKnownSpots.map((spot) => (
                <CircleMarker
                    key={`known-${spot.id}`}
                    center={[spot.lat, spot.lon]}
                    radius={10}
                    pathOptions={{
                        color: '#0f172a',
                        weight: 2.5,
                        dashArray: spot.category === 'unverified' ? '3 3' : undefined,
                        fillColor: knownCategoryColors[spot.category],
                        fillOpacity: 0.95,
                    }}
                >
                    <Popup>
                        <KnownSpotDetails spot={spot} />
                    </Popup>
                </CircleMarker>
            ))}
            {activeLayer && <LayerLegendCard layer={activeLayer} onClose={() => setActiveLayerId('')} />}
        </MapContainer>
    )
}