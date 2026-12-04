// Development-only page (/dev/spots, not in production builds): checks that the frontend reaches the API
// and that every code is translated. Plain on purpose; the real pages replace it, then delete this file.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ApiError } from '@/api/client'
import { getSpot, getSpots } from '@/api/spots'
import type { SpotCollection, SpotDetail } from '@/api/types'
import { config } from '@/config'
import { LANGUAGES } from '@/i18n'

function useErrorText() {
    const { t } = useTranslation()
    return (err: unknown) =>
        err instanceof ApiError && err.status === null
            ? t('common.apiUnreachable')
            : t('common.error', { message: err instanceof Error ? err.message : String(err) })
}

export default function DevSpotsPage() {
    const { t, i18n } = useTranslation()
    const errorText = useErrorText()
    const [spots, setSpots] = useState<SpotCollection | null>(null)
    const [listError, setListError] = useState<string | null>(null)
    const [selectedId, setSelectedId] = useState(1)
    const [spot, setSpot] = useState<SpotDetail | null>(null)
    const [spotError, setSpotError] = useState<string | null>(null)

    useEffect(() => {
        const abort = new AbortController()
        getSpots({}, abort.signal)
            .then(setSpots)
            .catch((err) => !abort.signal.aborted && setListError(errorText(err)))
        return () => abort.abort()
        // errorText changes with the language; the request does not need to repeat for that
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    useEffect(() => {
        const abort = new AbortController()
        setSpot(null)
        setSpotError(null)
        getSpot(selectedId, abort.signal)
            .then(setSpot)
            .catch((err) => !abort.signal.aborted && setSpotError(errorText(err)))
        return () => abort.abort()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [selectedId])

    const bySafety = spots?.features.reduce<Record<string, number>>((acc, f) => {
        acc[f.properties.safety] = (acc[f.properties.safety] ?? 0) + 1
        return acc
    }, {})

    return (
        <main className="mx-auto max-w-5xl space-y-6 p-6 text-sm">
            <header className="flex flex-wrap items-center gap-3">
                <h1 className="text-xl font-bold">Dev: API check</h1>
                <span className="text-white/60">{config.apiUrl}</span>
                <span className="ml-auto flex gap-2">
                    {LANGUAGES.map((lng) => (
                        <button
                            key={lng}
                            type="button"
                            onClick={() => void i18n.changeLanguage(lng)}
                            className={`rounded border px-2 py-1 ${i18n.resolvedLanguage === lng ? 'bg-white/20' : ''}`}
                        >
                            {t(`language.${lng}`)}
                        </button>
                    ))}
                </span>
            </header>

            <section>
                <h2 className="font-bold">GET /api/spots</h2>
                {listError && <p className="text-danger">{listError}</p>}
                {!spots && !listError && <p>{t('common.loading')}</p>}
                {spots && bySafety && (
                    <>
                        <p>
                            {spots.features.length} spots ·{' '}
                            {Object.entries(bySafety)
                                .map(([code, n]) => `${t(`safety.${code}`)}: ${n}`)
                                .join(' · ')}
                        </p>
                        <ul className="mt-2 flex max-h-40 flex-wrap gap-1 overflow-y-auto">
                            {spots.features.map((f) => (
                                <li key={f.id}>
                                    <button
                                        type="button"
                                        onClick={() => setSelectedId(f.id)}
                                        title={`${t(`safety.${f.properties.safety}`)}, ${t(`difficulty.${f.properties.difficulty}`)}, ${f.properties.height_m} m`}
                                        className={`rounded border px-1.5 ${f.id === selectedId ? 'bg-white/20' : ''}`}
                                    >
                                        {f.id}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </section>

            <section>
                <h2 className="font-bold">GET /api/spots/{selectedId}</h2>
                {spotError && <p className="text-danger">{spotError}</p>}
                {!spot && !spotError && <p>{t('common.loading')}</p>}
                {spot && (
                    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
                        <dt>safety</dt>
                        <dd>{t(`safety.${spot.safety}`)}</dd>
                        <dt>difficulty</dt>
                        <dd>{t(`difficulty.${spot.difficulty}`)} ({spot.jump.height_m} m)</dd>
                        <dt>seabed</dt>
                        <dd>{spot.water.seabed && t(`seabed.${spot.water.seabed}`)}</dd>
                        <dt>bottom</dt>
                        <dd>{spot.water.bottom_visibility && t(`bottom.${spot.water.bottom_visibility}`)}</dd>
                        <dt>exit</dt>
                        <dd>{spot.exit.type && t(`exit.${spot.exit.type}`)} ({spot.exit.distance_m} m)</dd>
                        <dt>exposure</dt>
                        <dd>{spot.exposure.level && t(`exposure.${spot.exposure.level}`)}</dd>
                        <dt>issues</dt>
                        <dd>
                            <ul className="list-disc pl-4">
                                {spot.issues.map((issue) => (
                                    <li key={issue.code}>
                                        <b>{t(`severity.${issue.severity}`)}:</b> {t(`issues.${issue.code}`, issue.values)}
                                    </li>
                                ))}
                            </ul>
                        </dd>
                    </dl>
                )}
            </section>
        </main>
    )
}
