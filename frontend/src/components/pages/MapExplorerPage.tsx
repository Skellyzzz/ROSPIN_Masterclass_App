import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/api/client'
import { getSpots } from '@/api/spots'
import type { Safety, SpotFeature } from '@/api/types'
import SpotMap from '@/components/map/SpotMap'
import { safetyColors } from '@/components/map/mapLayers'

const safetyOptions: Safety[] = ['promising', 'caution', 'unsafe']

export default function MapExplorerPage() {
    const { t } = useTranslation()
    const [spots, setSpots] = useState<SpotFeature[] | null>(null)
    const [error, setError] = useState<unknown>(null)
    const [attempt, setAttempt] = useState(0)
    const [selected, setSelected] = useState<Safety[]>([])
    const [difficulty, setDifficulty] = useState('')
    const [height, setHeight] = useState('0')
    const [open, setOpen] = useState(false)

    useEffect(() => {
        const controller = new AbortController()
        getSpots({}, controller.signal).then((result) => {
            if (!controller.signal.aborted) setSpots(result.features)
        }).catch((err: unknown) => {
            if (!controller.signal.aborted) setError(err)
        })
        return () => controller.abort()
    }, [attempt])

    const filtered = useMemo(() => (spots ?? []).filter(({ properties }) =>
        (!selected.length || selected.includes(properties.safety)) &&
        (!difficulty || properties.difficulty <= Number(difficulty)) &&
        (!height || properties.height_m >= Number(height))), [spots, selected, difficulty, height])

    return (
        <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 pt-2">
            <header className="shrink-0">
                <h1 className="font-display text-2xl font-bold">{t('map.title')}</h1>
                <p className="text-sm text-amber-200">{t('map.warning')}</p>
                <div className="flex flex-wrap gap-x-4 text-sm" aria-label={t('map.legend')}>
                    {safetyOptions.map((safety) => <span key={safety} className="flex items-center gap-1"><span aria-hidden="true" className="h-3 w-3 rounded-full border border-white" style={{ backgroundColor: safetyColors[safety] }} />{t(`safety.${safety}`)}</span>)}
                </div>
            </header>
            <div className="flex min-h-0 flex-1 flex-col gap-2 md:flex-row">
                <aside className="flex max-h-[35%] shrink-0 flex-col overflow-hidden rounded-xl border border-white/10 bg-panel p-3 md:max-h-none md:w-64">
                    <button type="button" className="min-h-11 text-left font-bold md:hidden" aria-expanded={open} aria-controls="map-filters" onClick={() => setOpen(!open)}>{t('map.filters')}</button>
                    <div id="map-filters" className={`${open ? 'block' : 'hidden'} min-h-0 space-y-3 overflow-y-auto md:block`}>
                        <h2 className="hidden font-bold md:block">{t('map.filters')}</h2>
                        <fieldset><legend className="font-semibold">{t('map.safety')}</legend>
                            {safetyOptions.map((safety) => <label key={safety} className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={selected.includes(safety)} onChange={(event) => setSelected(event.target.checked ? [...selected, safety] : selected.filter((item) => item !== safety))} />{t(`safety.${safety}`)}</label>)}
                        </fieldset>
                        <label className="block">{t('map.difficulty')}<select className="mt-1 min-h-11 w-full rounded bg-slate-800 p-2" value={difficulty} onChange={(event) => setDifficulty(event.target.value)}><option value="">{t('map.any')}</option>{[1, 2, 3, 4, 5].map((level) => <option key={level} value={level}>{t(`difficulty.${level}`)}</option>)}</select></label>
                        <label className="block">{t('map.height')}<input className="mt-1 min-h-11 w-full rounded bg-slate-800 p-2" type="number" min="0" value={height} onChange={(event) => setHeight(event.target.value)} /></label>
                        <button className="min-h-11 rounded border border-white/30 px-3" type="button" onClick={() => { setSelected([]); setDifficulty(''); setHeight('0') }}>{t('map.reset')}</button>
                    </div>
                    {spots && <p className="mt-2 text-sm" aria-live="polite">{t('map.count', { count: filtered.length, total: spots.length })}</p>}
                </aside>
                <div className="relative min-h-0 flex-1 overflow-hidden rounded-xl border border-white/10 bg-slate-800">
                    <SpotMap spots={filtered} allSpots={spots ?? emptySpots} />
                    {!spots && !error && <div role="status" className="absolute bottom-3 left-3 z-[500] rounded bg-panel p-3">{t('common.loading')}</div>}
                    {error != null && <div role="alert" className="absolute bottom-3 left-3 z-[500] rounded bg-panel p-3">{error instanceof ApiError && error.status === null ? t('common.apiUnreachable') : t('common.error', { message: error instanceof Error ? error.message : String(error) })} <button type="button" className="min-h-11 min-w-11 underline" onClick={() => { setError(null); setSpots(null); setAttempt((value) => value + 1) }}>{t('map.retry')}</button></div>}
                    {spots && !filtered.length && <p role="status" className="absolute bottom-3 left-3 z-[500] rounded bg-panel p-3">{t(spots.length ? 'map.empty' : 'map.noSpots')}</p>}
                </div>
            </div>
        </section>
    )
}

const emptySpots: SpotFeature[] = []