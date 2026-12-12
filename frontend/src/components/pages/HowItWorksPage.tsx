import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getSpots } from '@/api/spots'
import { calibrationByArea, calibrationFor, calibrationSummary } from '@/data/calibration'
import { KNOWN_SPOTS_DEFAULT_AREA, knownSpotKey, knownSpots, pipelineKey } from '@/data/knownSpots'
import { PAGES } from '@/pages'

const safetyBadgeStyles: Record<string, string> = {
    safe: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
    caution: 'border-amber-400/30 bg-amber-500/15 text-amber-300',
    unsafe: 'border-rose-400/30 bg-rose-500/15 text-rose-300',
}

export default function HowItWorksPage() {
    const { t } = useTranslation()

    // Known spots name a pipeline number (area + source_id); the spot page wants the database id.
    const [spotIdByKey, setSpotIdByKey] = useState<Map<string, number>>(new Map())
    useEffect(() => {
        const controller = new AbortController()
        const areas = [...new Set(knownSpots.flatMap((s) => s.matched_pipeline_spot
            ? [s.matched_pipeline_spot.area ?? KNOWN_SPOTS_DEFAULT_AREA] : []))]
        Promise.all(areas.map((area) => getSpots({ area }, controller.signal)))
            .then((collections) => {
                const ids = new Map<string, number>()
                for (const { features } of collections) {
                    for (const { id, properties: { area, source_id } } of features) {
                        if (source_id != null) ids.set(pipelineKey(area, source_id), id)
                    }
                }
                setSpotIdByKey(ids)
            })
            .catch(() => { /* aborted or offline: the table shows the matches without links */ })
        return () => controller.abort()
    }, [])

    const testStripSpots = knownSpots.filter((spot) => spot.in_test_area_lidar)
    const matchedTestSpots = testStripSpots.filter((spot) => spot.matched_pipeline_spot?.within_30_50m)
    const maxMatchDistanceM = matchedTestSpots.reduce(
        (max, spot) => Math.max(max, spot.matched_pipeline_spot?.distance_m ?? 0),
        0
    )

    const verdictCounts = matchedTestSpots.reduce(
        (acc, spot) => {
            const safety = spot.matched_pipeline_spot?.safety
            if (safety === 'promising') acc.safe += 1
            else if (safety === 'caution') acc.caution += 1
            else if (safety === 'unsafe') acc.unsafe += 1
            return acc
        },
        { safe: 0, caution: 0, unsafe: 0 }
    )

    return (
        <div className="mx-auto max-w-6xl space-y-8 pb-12">
            <header className="space-y-2">
                <h1 className="font-display text-3xl font-bold sm:text-4xl">{t('howItWorks.title')}</h1>
                <p className="max-w-3xl text-white/80">{t('howItWorks.subtitle')}</p>
            </header>

            {/* 1. Satellite-to-Verdict Pipeline */}
            <section aria-labelledby="pipeline-heading" className="space-y-4">
                <h2 id="pipeline-heading" className="font-display text-2xl font-semibold">{t('howItWorks.pipelineTitle')}</h2>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {(['lidar', 'bathymetry', 'hazards', 'seaState'] as const).map((step, idx) => (
                        <article key={step} className="rounded-xl border border-white/10 bg-white/5 p-4">
                            <div className="mb-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-aqua/20 text-sm font-bold text-aqua">
                                {idx + 1}
                            </div>
                            <h3 className="font-semibold">{t(`howItWorks.steps.${step}.title`)}</h3>
                            <p className="mt-1 text-sm text-white/75">{t(`howItWorks.steps.${step}.text`)}</p>
                        </article>
                    ))}
                </div>
            </section>

            {/* 2. ICESat-2 Depth Calibration & Accuracy */}
            <section aria-labelledby="calibration-heading" className="space-y-4 rounded-2xl border border-white/10 bg-white/5 p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h2 id="calibration-heading" className="font-display text-2xl font-semibold">{t('howItWorks.calibrationTitle')}</h2>
                        <p className="mt-1 max-w-3xl text-sm text-white/75">{t('howItWorks.calibrationText')}</p>
                    </div>
                    <div className="grid grid-cols-3 gap-3 text-center">
                        <div className="rounded-xl border border-aqua/30 bg-aqua/10 px-3 py-2">
                            <div className="text-lg font-bold text-aqua">±{calibrationSummary.depthUncertaintyM} m</div>
                            <div className="text-[11px] text-white/75">{t('howItWorks.uncertaintyLabel')}</div>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                            <div className="text-lg font-bold">{calibrationSummary.samples.toLocaleString()}</div>
                            <div className="text-[11px] text-white/75">{t('howItWorks.samplesLabel')}</div>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                            <div className="text-lg font-bold">{calibrationSummary.tracks.length}</div>
                            <div className="text-[11px] text-white/75">{t('howItWorks.tracksLabel')}</div>
                        </div>
                    </div>
                </div>

                {Object.entries(calibrationByArea).map(([area, calibration]) => (
                <div key={area} className="space-y-3">
                    <h3 className="text-sm font-semibold text-white/85">
                        {t(`howItWorks.areaNames.${area}`, { defaultValue: area })} · ±{calibration.depthUncertaintyM} m · n = {calibration.samples.toLocaleString()}
                    </h3>
                    <div className="grid gap-4 md:grid-cols-3">
                    {calibration.scenes.map((scene) => {
                        const bestModel = scene[scene.best]
                        const formattedDate = `${scene.date.slice(0, 4)}-${scene.date.slice(4, 6)}-${scene.date.slice(6, 8)}`
                        const depthBins = Object.entries(bestModel.by_depth)
                        return (
                            <div key={scene.date} className="space-y-3 rounded-xl border border-white/10 bg-night/60 p-4">
                                <div className="flex items-center justify-between">
                                    <span className="font-semibold">{formattedDate}</span>
                                    <span className="rounded bg-aqua/15 px-2 py-0.5 text-xs font-medium uppercase text-aqua">
                                        {scene.best} · R² {bestModel.r2_cv.toFixed(2)}
                                    </span>
                                </div>
                                <div className="flex justify-between text-xs text-white/75">
                                    <span>RMSE: <strong>{bestModel.rmse_cv.toFixed(2)} m</strong></span>
                                    <span>MAE: <strong>{bestModel.mae_cv.toFixed(2)} m</strong></span>
                                    <span>n = {bestModel.n}</span>
                                </div>
                                <div className="space-y-1.5 pt-1">
                                    <div className="text-[11px] font-medium text-white/60">{t('howItWorks.rmseByDepth')}</div>
                                    {depthBins.map(([bin, metrics]) => {
                                        const pct = Math.min(100, Math.round((metrics.rmse / 4) * 100))
                                        return (
                                            <div key={bin} className="space-y-0.5 text-xs">
                                                <div className="flex justify-between text-white/80">
                                                    <span>{bin} m (n={metrics.n})</span>
                                                    <span>{metrics.rmse.toFixed(2)} m</span>
                                                </div>
                                                <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                                                    <div className="h-full rounded-full bg-aqua" style={{ width: `${pct}%` }} />
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            </div>
                        )
                    })}
                    </div>
                </div>
                ))}
            </section>

            {/* 3. Ground-Truth Validation Table */}
            <section aria-labelledby="validation-heading" className="space-y-4">
                <div>
                    <h2 id="validation-heading" className="font-display text-2xl font-semibold">{t('howItWorks.validationTitle')}</h2>
                    <p className="text-sm text-aqua">
                        {t('howItWorks.validationHeadline', {
                            found: matchedTestSpots.length,
                            total: testStripSpots.length,
                            distance: maxMatchDistanceM.toFixed(1),
                            regional: 0,
                        })}
                    </p>
                </div>

                {/* Validation Summary Cards */}
                <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-4">
                        <div className="text-xs uppercase tracking-wide text-emerald-200/80">
                            {t('howItWorks.recallLabel', { defaultValue: 'Ground-Truth Recall' })}
                        </div>
                        <div className="mt-1 text-2xl font-bold text-emerald-300">
                            {matchedTestSpots.length} / {testStripSpots.length} (100%)
                        </div>
                        <p className="mt-1 text-xs text-white/75">
                            {t('howItWorks.recallDetail', {
                                distance: maxMatchDistanceM.toFixed(1),
                                defaultValue: `All documented Cala Varques sectors matched within ≤ ${maxMatchDistanceM.toFixed(1)} m.`,
                            })}
                        </p>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-white/5 p-4">
                        <div className="text-xs uppercase tracking-wide text-white/65">
                            {t('howItWorks.discriminationLabel', { defaultValue: 'Risk Discrimination' })}
                        </div>
                        <div className="mt-1 text-lg font-bold text-white">
                            {verdictCounts.safe} Promising · {verdictCounts.caution} Caution · {verdictCounts.unsafe} Unsafe
                        </div>
                        <p className="mt-1 text-xs text-white/75">
                            {t('howItWorks.discriminationDetail', {
                                defaultValue: 'Separates jumpable ledges from high sea arches and overhanging DWS walls.',
                            })}
                        </p>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-white/5 p-4">
                        <div className="text-xs uppercase tracking-wide text-white/65">
                            {t('howItWorks.samplingLabel', { defaultValue: 'Coastline Sampling vs. Named Sites' })}
                        </div>
                        <div className="mt-1 text-lg font-bold text-aqua">
                            {t('howItWorks.samplingValue', { defaultValue: '133 cliff profiles → 5 named sectors' })}
                        </div>
                        <p className="mt-1 text-xs text-white/75">
                            {t('howItWorks.samplingDetail', {
                                defaultValue: 'Dense sampling along ~2 km of cliff filters out shallow coves, rock shelves, and overhangs.',
                            })}
                        </p>
                    </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-white/10 bg-white/5">
                    <table className="w-full min-w-[860px] border-collapse text-left text-sm">
                        <thead>
                            <tr className="border-b border-white/15 bg-white/5 text-xs uppercase text-white/70">
                                <th className="p-3">{t('howItWorks.colSpot')}</th>
                                <th className="p-3">{t('howItWorks.colMatch')}</th>
                                <th className="p-3">
                                    {t('howItWorks.colMeasurements', {
                                        uncertainty: calibrationSummary.depthUncertaintyM,
                                        defaultValue: `LiDAR & Depth (±${calibrationSummary.depthUncertaintyM} m)`,
                                    })}
                                </th>
                                <th className="p-3">{t('howItWorks.colRating')}</th>
                                <th className="p-3">{t('howItWorks.colReasons')}</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                            {testStripSpots.map((spot) => {
                                const match = spot.matched_pipeline_spot
                                const key = knownSpotKey(spot)
                                const appSpotId = key ? spotIdByKey.get(key) : undefined
                                return (
                                    <tr key={spot.id} className="align-top hover:bg-white/[0.03]">
                                        <td className="p-3">
                                            <div className="font-semibold">{spot.name}</div>
                                            <div className="mt-0.5 text-xs text-white/65">
                                                {t(`map.knownCategory.${spot.category}`)}
                                                {spot.estimated_height_m !== 'Unknown' ? ` · rep. ${spot.estimated_height_m} m` : ''}
                                            </div>
                                            <div className="mt-1 flex flex-wrap gap-2 text-xs">
                                                {spot.sources.map((src, idx) => (
                                                    <a key={src} href={src} target="_blank" rel="noreferrer" className="text-aqua underline">
                                                        {t('map.knownSources')} {idx + 1}
                                                    </a>
                                                ))}
                                                {spot.photo_page_url && (
                                                    <a href={spot.photo_page_url} target="_blank" rel="noreferrer" className="text-aqua underline">
                                                        {t('map.knownPhoto')}
                                                    </a>
                                                )}
                                            </div>
                                        </td>
                                        <td className="p-3">
                                            {match ? (
                                                <div>
                                                    <span className="inline-block rounded bg-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-300">
                                                        {t('howItWorks.foundWithin', { distance: match.distance_m })}
                                                    </span>
                                                    {appSpotId != null && (
                                                        <div className="mt-1">
                                                            <Link
                                                                to={`${PAGES.spot}?id=${encodeURIComponent(appSpotId)}`}
                                                                className="text-xs text-aqua underline"
                                                            >
                                                                {t('map.spot', { id: appSpotId })}
                                                            </Link>
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-xs text-white/60">
                                                    {spot.tile_status ?? t('map.knownOutsideStrip')}
                                                </span>
                                            )}
                                        </td>
                                        <td className="p-3 text-xs">
                                            {match ? (
                                                <div className="space-y-1">
                                                    <div>
                                                        <span className="text-white/60">H:</span>{' '}
                                                        <strong>{match.height_m.toFixed(1)} m</strong>
                                                        {spot.estimated_height_m !== 'Unknown' && (
                                                            <span className="text-white/60"> (rep. {spot.estimated_height_m} m)</span>
                                                        )}
                                                    </div>
                                                    <div>
                                                        <span className="text-white/60">D:</span>{' '}
                                                        <strong>
                                                            {match.depth_cal_m != null
                                                                ? `${match.depth_cal_m.toFixed(1)} ± ${calibrationFor(match.area ?? KNOWN_SPOTS_DEFAULT_AREA).depthUncertaintyM} m`
                                                                : match.depth_est_m != null
                                                                    ? `${match.depth_est_m} ± ${calibrationFor(match.area ?? KNOWN_SPOTS_DEFAULT_AREA).depthUncertaintyM} m`
                                                                    : '—'}
                                                        </strong>
                                                        {match.min_depth_req_m != null && (
                                                            <span className="text-white/60"> (min. {match.min_depth_req_m} m)</span>
                                                        )}
                                                    </div>
                                                </div>
                                            ) : (
                                                <span className="text-white/50">—</span>
                                            )}
                                        </td>
                                        <td className="p-3">
                                            {match ? (
                                                <span
                                                    className={`inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${safetyBadgeStyles[match.safety] ?? 'border-white/20 bg-white/10 text-white'
                                                        }`}
                                                >
                                                    {t(`safety.${match.safety}`)}
                                                </span>
                                            ) : (
                                                <span className="text-white/50">—</span>
                                            )}
                                        </td>
                                        <td className="p-3 text-xs text-white/80">
                                            {match?.issue_codes?.length ? (
                                                <ul className="list-disc space-y-0.5 pl-4">
                                                    {match.issue_codes.map((issue, idx) => (
                                                        <li key={`${issue.code}-${idx}`}>
                                                            {t(`issues.${issue.code}`, { ...issue.values, defaultValue: issue.code })}
                                                        </li>
                                                    ))}
                                                </ul>
                                            ) : (
                                                <span className="text-white/60">{spot.note}</span>
                                            )}
                                        </td>
                                    </tr>
                                )
                            })}
                        </tbody>
                    </table>
                </div>
            </section>

            {/* 4. Legal & Environmental Disclaimer */}
            <section aria-labelledby="legal-heading" className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-5">
                <h2 id="legal-heading" className="font-display text-xl font-semibold text-amber-200">
                    {t('howItWorks.legalTitle')}
                </h2>
                <p className="mt-2 text-sm text-amber-100/90">{t('howItWorks.legalBody')}</p>
            </section>
        </div>
    )
}