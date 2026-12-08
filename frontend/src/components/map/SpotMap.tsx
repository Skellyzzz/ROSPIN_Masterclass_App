import { useEffect, useState } from 'react'
import { latLngBounds } from 'leaflet'
import { CircleMarker, ImageOverlay, LayersControl, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import 'leaflet/dist/leaflet.css'

import type { SpotFeature } from '@/api/types'
import { MAP_LAYERS, safetyColors } from '@/components/map/mapLayers'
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

export default function SpotMap({ spots, allSpots }: { spots: SpotFeature[]; allSpots: SpotFeature[] }) {
    const { t } = useTranslation()
    const [basemap, setBasemap] = useState<'satellite' | 'osm'>('satellite')
    return (
        <MapContainer center={[39.7, 2.9]} zoom={9} className="h-full w-full" scrollWheelZoom>
            <label className="absolute right-2 top-2 z-[500] rounded bg-white p-2 text-sm text-slate-900">
                <span className="sr-only">{t('map.basemap')}</span>
                <select aria-label={t('map.basemap')} className="min-h-11 max-w-full" value={basemap} onChange={(event) => setBasemap(event.target.value as 'satellite' | 'osm')}>
                    <option value="satellite">{t('map.satellite')}</option>
                    <option value="osm">{t('map.openStreetMap')}</option>
                </select>
            </label>
            {basemap === 'satellite'
                ? <TileLayer key="satellite" url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" attribution="Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community" />
                : <TileLayer key="osm" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />}
            {MAP_LAYERS.length > 0 && <LayersControl position="topright">{MAP_LAYERS.map((layer) => (
                <LayersControl.Overlay key={layer.id} name={layer.label}>
                    <ImageOverlay url={layer.imageUrl} bounds={layer.bounds} />
                </LayersControl.Overlay>
            ))}</LayersControl>}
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
        </MapContainer>
    )
}