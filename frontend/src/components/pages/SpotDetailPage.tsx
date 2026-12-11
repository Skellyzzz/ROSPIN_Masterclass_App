import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/api/client'
import { getSpot } from '@/api/spots'
import type { SpotDetail } from '@/api/types'
import { PAGES } from '@/pages'
import SpotWaveForecast from '@/components/pages/SpotWaveForecast'
import FavoriteButton from '@/components/spots/FavoriteButton'

const PROTOTYPE_BASE_PATH = '/gis-prototype'
const DEPTH_UNCERTAINTY_M = 2
const tabs = ['view3d', 'jump', 'water', 'exitSwim', 'conditions'] as const
type Tab = typeof tabs[number]
type Result = { key: string; spot?: SpotDetail; error?: unknown }

function issueSource(code: string): string {
    if (['rocks_at_entry', 'possible_rocks_at_entry', 'surface_rocks', 'possible_surface_rocks', 'rock_shelf_at_base', 'possible_submerged_rocks', 'breaking_waves'].includes(code)) return 'orthophoto'
    if (code === 'rocky_seabed') return 'habitat'
    if (['too_shallow', 'depth_borderline', 'bottom_visible', 'dark_bottom', 'no_water_observation'].includes(code)) return 'depth'
    if (['turbid_water', 'frequent_foam', 'floating_algae'].includes(code)) return 'satellite'
    if (['exit_swim', 'long_swim_to_exit', 'no_exit_found', 'exit_may_be_farther', 'needs_run_up', 'no_run_up', 'water_far', 'water_far_base_hazard', 'ledge_to_clear', 'crevasse_behind'].includes(code)) return 'lidar'
    return 'analysis'
}

// The prototype numbers spots as the pipeline does (source_id), not by database id.
function Prototype({ sourceId }: { sourceId: number | null }) {
    const { t } = useTranslation()
    const [loading, setLoading] = useState(true)
    const src = `${PROTOTYPE_BASE_PATH}/index.html${sourceId == null ? '' : `#punct-${sourceId}`}`
    return <div className="space-y-3">
        <p className="text-amber-200">{t('spotDetail.warning')}</p>
        {sourceId == null && <p>{t('spotDetail.prototypeHint')}</p>}
        <p>{t('spotDetail.iframeFallback')} <a className="underline" href={src} target="_blank" rel="noreferrer">{t('spotDetail.openPrototype')}</a></p>
        {loading && <p role="status">{t('common.loading')}</p>}
        <iframe title={t('spotDetail.iframeTitle')} src={src} onLoad={() => setLoading(false)} className="h-[min(80dvh,900px)] min-h-80 w-full rounded-xl border border-white/20" />
    </div>
}

export default function SpotDetailPage() {
    const { t, i18n } = useTranslation()
    const [params] = useSearchParams()
    const raw = params.get('id')
    const id = raw && /^\d+$/.test(raw) ? Number(raw) : NaN
    const valid = Number.isSafeInteger(id) && id > 0 && params.getAll('id').length === 1
    const [attempt, setAttempt] = useState(0)
    const [result, setResult] = useState<Result | null>(null)
    const [tab, setTab] = useState<Tab>('view3d')
    const refs = useRef<(HTMLButtonElement | null)[]>([])
    const key = `${id}:${attempt}`

    useEffect(() => {
        if (!valid) return
        const controller = new AbortController()
        getSpot(id, controller.signal).then(
            (spot) => { if (!controller.signal.aborted) setResult({ key, spot }) },
            (error: unknown) => { if (!controller.signal.aborted) setResult({ key, error }) },
        )
        return () => controller.abort()
    }, [id, key, valid])

    function onTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
        let next = index
        if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
        else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = tabs.length - 1
        else return
        event.preventDefault()
        setTab(tabs[next])
        refs.current[next]?.focus()
    }

    const number = (value: number | null, unit = '') => value == null ? t('spotDetail.unavailable') : `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(value)}${unit}`
    const code = (group: string, value: string | null) => value == null ? t('spotDetail.unavailable') : t(`${group}.${value}`, { defaultValue: value })
    const row = (label: string, value: ReactNode, source: string) => <div className="rounded-lg bg-white/5 p-3"><dt className="text-sm text-white/75">{label}</dt><dd className="font-semibold">{value}</dd><p className="mt-1 text-xs text-white/60">{t('dataSources.label')}: {t(`dataSources.${source}`)}</p></div>
    const current = result?.key === key ? result : null
    const spot = current?.spot

    return <div className="mx-auto max-w-6xl space-y-5">
        <Link className="inline-flex min-h-11 items-center text-aqua underline" to={PAGES.map}>{t('spotDetail.back')}</Link>
        {!valid ? <p role="alert">{t('spotDetail.invalid')}</p> : !current ? <p role="status">{t('common.loading')}</p> : current.error ?
            <div role="alert"><p>{current.error instanceof ApiError && current.error.status === 404 ? t('spotDetail.notFound') : t('spotDetail.error')}</p>{!(current.error instanceof ApiError && current.error.status === 404) && <button className="min-h-11 underline" type="button" onClick={() => setAttempt((value) => value + 1)}>{t('spotDetail.retry')}</button>}</div> : spot && <>
            <header><h1 className="font-display text-3xl font-bold">{t('spotDetail.title', { id: spot.id })}</h1><p className="mt-2 text-lg">{t('spotDetail.verdict')}: <strong>{code('safety', spot.safety)}</strong></p><p className="text-sm text-white/60">{t('dataSources.label')}: {t('dataSources.analysis')}</p><div className="mt-4"><FavoriteButton key={spot.id} spotId={spot.id} /></div></header>
            <SpotWaveForecast latitude={spot.location[1]} longitude={spot.location[0]} facingDeg={spot.exposure.facing_deg} openMask={spot.exposure.open_mask} />
            <div role="tablist" aria-label={t('spotDetail.title', { id: spot.id })} className="flex flex-wrap gap-2 border-b border-white/20">{tabs.map((item, index) => <button key={item} ref={(element) => { refs.current[index] = element }} id={`spot-tab-${item}`} role="tab" type="button" aria-selected={tab === item} aria-controls={`spot-panel-${item}`} tabIndex={tab === item ? 0 : -1} onClick={() => setTab(item)} onKeyDown={(event) => onTabKey(event, index)} className={`min-h-11 rounded-t-lg px-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua ${tab === item ? 'bg-aqua/20 text-aqua' : 'hover:bg-white/10'}`}>{t(`spotDetail.${item}`)}</button>)}</div>
            <div role="tabpanel" id={`spot-panel-${tab}`} aria-labelledby={`spot-tab-${tab}`} tabIndex={0}>
                {tab === 'view3d' ? <Prototype key={spot.id} sourceId={spot.source_id} /> : <dl className="grid gap-3 sm:grid-cols-2">
                    {tab === 'jump' && <>{row(t('spotDetail.difficulty'), code('difficulty', String(spot.difficulty)), 'analysis')}{row(t('spotDetail.clearance'), number(spot.jump.clearance_m, ' m'), 'lidar')}{row(t('spotDetail.runUp'), number(spot.jump.run_up_m, ' m'), 'lidar')}{row(t('spotDetail.faceAngle'), number(spot.jump.face_angle_deg, '°'), 'lidar')}{row(t('spotDetail.ledge'), number(spot.jump.ledge_h_m, ' m'), 'lidar')}{row(t('spotDetail.crevasse'), t(spot.jump.crevasse_behind ? 'spotDetail.yes' : 'spotDetail.no'), 'lidar')}</>}
                    {tab === 'water' && <>{row(t('spotDetail.seabed'), code('seabed', spot.water.seabed), 'habitat')}{row(t('spotDetail.visibility'), code('bottom', spot.water.bottom_visibility), 'depth')}{row(t('spotDetail.turbidity'), number(spot.water.turbidity_fnu, ' FNU'), 'satellite')}{row(t('spotDetail.chlorophyll'), number(spot.water.chl_mg_m3, ' mg/m³'), 'satellite')}</>}
                    {tab === 'exitSwim' && <>{row(t('spotDetail.exitType'), code('exit', spot.exit.type), 'lidar')}{row(t('spotDetail.distance'), number(spot.exit.distance_m, ' m'), 'lidar')}</>}
                    {tab === 'conditions' && <>{row(t('spotDetail.exposure'), code('exposure', spot.exposure.level), 'waveHistory')}{row(t('spotDetail.facing'), number(spot.exposure.facing_deg, '°'), 'waveHistory')}{row(t('spotDetail.calm'), number(spot.exposure.summer_calm_days_pct, '%'), 'waveHistory')}{row(t('spotDetail.months'), spot.best_months.length ? spot.best_months.map((month) => new Intl.DateTimeFormat(i18n.language, { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2020, month - 1, 1)))).join(', ') : t('spotDetail.noMonths'), 'bestMonths')}</>}
                </dl>}
            </div>
            <section aria-labelledby="spot-reasons"><h2 id="spot-reasons" className="text-xl font-semibold">{t('spotDetail.reasons')}</h2>{spot.issues.length ? <ul className="list-disc pl-6">{spot.issues.map((issue, index) => <li key={`${issue.code}-${index}`}>{code('severity', issue.severity)}: {t(`issues.${issue.code}`, { ...issue.values, defaultValue: issue.code })} <span className="text-xs text-white/60">({t('dataSources.label')}: {t(`dataSources.${issueSource(issue.code)}`)})</span></li>)}</ul> : <p>{t('spotDetail.noReasons')}</p>}</section>
            <dl className="grid gap-3 sm:grid-cols-3">{row(t('spotDetail.height'), number(spot.jump.height_m, ' m'), 'lidar')}{row(t('spotDetail.depth'), spot.water.depth_est_m == null ? t('spotDetail.unavailable') : `${number(spot.water.depth_est_m, ' m')} ± ${number(DEPTH_UNCERTAINTY_M, ' m')}`, 'depth')}{row(t('spotDetail.required'), number(spot.water.min_depth_req_m, ' m'), 'analysis')}</dl>
        </>}
    </div>
}
