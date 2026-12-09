import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { Safety, SpotFeature } from '@/api/types'
import heroCliff from '@/assets/hero-cliff.png'
import { PAGES } from '@/pages'
import { getFavorites, removeFavorite } from '@/api/favorites'

const safetyOptions: Safety[] = ['promising', 'caution', 'unsafe']
const control = 'mt-1 min-h-11 w-full rounded-lg border border-white/30 bg-slate-800 p-2 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua'
const action = 'inline-flex min-h-11 items-center rounded-lg px-3 font-semibold text-aqua underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua'

export default function FavoritesPage() {
    const { t, i18n } = useTranslation()
    const [spots, setSpots] = useState<SpotFeature[] | null>(null)
    const [error, setError] = useState(false)
    const [removeError, setRemoveError] = useState('')
    const [attempt, setAttempt] = useState(0)
    const [search, setSearch] = useState('')
    const [safety, setSafety] = useState('')
    const [sort, setSort] = useState('recent')

    useEffect(() => {
        const controller = new AbortController()
        getFavorites(controller.signal).then((result) => {
            if (!controller.signal.aborted) setSpots(result)
        }).catch(() => {
            if (!controller.signal.aborted) setError(true)
        })
        return () => controller.abort()
    }, [attempt])

    async function remove(id: number, title: string) {
        setRemoveError('')
        try {
            await removeFavorite(id)
            setSpots((current) => current?.filter((item) => item.id !== id) ?? null)
        } catch {
            setRemoveError(t('favorites.removeError', { spot: title }))
        }
    }

    const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 })
    const query = search.trim().toLocaleLowerCase(i18n.language)
    const filtered = useMemo(() => (spots ?? []).filter((spot) => {
        const title = t('map.spot', { id: spot.id }).toLocaleLowerCase(i18n.language)
        const [lon, lat] = spot.geometry.coordinates
        const formatter = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 })
        const location = `${lat} ${lon} ${formatter.format(lat)} ${formatter.format(lon)} ${t('favorites.coordinates', { lat: formatter.format(lat), lon: formatter.format(lon) })}`.toLocaleLowerCase(i18n.language)
        return (!query || title.includes(query) || String(spot.id).includes(query) || location.includes(query)) && (!safety || spot.properties.safety === safety)
    }).sort((a, b) => {
        if (sort === 'name') return t('map.spot', { id: a.id }).localeCompare(t('map.spot', { id: b.id }), i18n.language)
        if (sort === 'height') return b.properties.height_m - a.properties.height_m || a.id - b.id
        if (sort === 'difficulty') return a.properties.difficulty - b.properties.difficulty || a.id - b.id
        return 0
    }), [spots, query, safety, sort, t, i18n.language])

    return <div className="mx-auto max-w-7xl space-y-6">
        <header><h1 className="font-display text-3xl font-bold sm:text-4xl">{t('favorites.title')}</h1><p className="mt-2 text-white/80">{t('favorites.subtitle')}</p><p className="mt-2 text-sm text-white/80">{t('map.warning')}</p></header>
        {error ? <div role="alert" className="rounded-xl border border-white/10 bg-panel p-4"><p>{t('favorites.error')}</p><button type="button" className={action} onClick={() => { setError(false); setAttempt((value) => value + 1) }}>{t('favorites.retry')}</button></div> : !spots ? <p role="status">{t('common.loading')}</p> : <>
            <div className="grid gap-3 rounded-xl border border-white/10 bg-panel p-4 sm:grid-cols-3">
                <label>{t('favorites.search')}<input className={control} type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
                <label>{t('favorites.filterSafety')}<select className={control} value={safety} onChange={(event) => setSafety(event.target.value)}><option value="">{t('map.any')}</option>{safetyOptions.map((item) => <option key={item} value={item}>{t(`safety.${item}`)}</option>)}</select></label>
                <label>{t('favorites.sort')}<select className={control} value={sort} onChange={(event) => setSort(event.target.value)}><option value="recent">{t('favorites.sortRecent')}</option><option value="name">{t('favorites.sortName')}</option><option value="height">{t('favorites.sortHeight')}</option><option value="difficulty">{t('favorites.sortDifficulty')}</option></select></label>
            </div>
            {removeError && <p role="alert" className="rounded-xl border border-warn/50 bg-warn/10 p-4 text-sm">{removeError}</p>}
            <div aria-live="polite"><p className="font-semibold">{t('favorites.total', { total: spots.length })}</p><p className="text-sm text-white/80">{t('favorites.count', { shown: filtered.length, total: spots.length })}</p></div>
            {!filtered.length ? spots.length ? <p role="status">{t('favorites.noMatches')}</p> : <section role="status" className="rounded-2xl border border-white/10 bg-panel p-6"><h2 className="font-display text-xl font-bold">{t('favorites.emptyTitle')}</h2><p className="mt-2 text-white/80">{t('favorites.emptyDescription')}</p><Link className={`${action} mt-2`} to={PAGES.map}>{t('favorites.explore')}</Link></section> : <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{filtered.map((spot) => {
                const [lon, lat] = spot.geometry.coordinates
                const validCoordinates = Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90
                const title = t('map.spot', { id: spot.id })
                return <li key={spot.id} className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-panel transition duration-200 hover:-translate-y-1 hover:border-white/30 hover:shadow-xl">
                    <div className="group relative overflow-hidden"><img src={heroCliff} alt="" className="h-40 w-full object-cover transition-transform duration-300 group-hover:scale-105" /><span className="absolute bottom-2 right-2 rounded bg-slate-950/85 px-2 py-1 text-xs text-white">{t('favorites.genericImage')}</span></div>
                    <div className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="font-display text-xl font-bold">{title}</h2><span className="rounded-full border border-white/30 px-2 py-1 text-sm">{t(`safety.${spot.properties.safety}`)}</span></div>
                    <p className="mt-3 text-white/80">{t('map.heightValue', { height: number.format(spot.properties.height_m) })} · {t(`difficulty.${spot.properties.difficulty}`)}</p>
                    {validCoordinates && <p className="mt-1 text-sm text-white/80">{t('favorites.coordinates', { lat: number.format(lat), lon: number.format(lon) })}</p>}
                    <div className="mt-3 flex flex-wrap gap-1"><Link className={action} to={`${PAGES.spot}?id=${encodeURIComponent(spot.id)}`} aria-label={t('favorites.detailsFor', { spot: title })}>{t('map.details')}</Link>{validCoordinates && <a className={action} href={`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`} aria-label={t('favorites.mapFor', { spot: title })}>{t('favorites.map')}</a>}<button type="button" className={action} aria-label={t('favorites.removeFor', { spot: title })} onClick={() => { if (window.confirm(t('favorites.confirmRemove', { spot: title }))) void remove(spot.id, title) }}>{t('favorites.remove')}</button></div>
                    </div>
                </li>
            })}</ul>}
        </>}
    </div>
}