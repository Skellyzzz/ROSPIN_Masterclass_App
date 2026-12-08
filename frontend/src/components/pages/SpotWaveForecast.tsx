import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

type ForecastState =
    | { status: 'loading' }
    | { status: 'error' }
    | { status: 'ready'; maxWaveM: number | null }

interface MarineResponse {
    hourly?: {
        time?: string[]
        wave_height?: (number | null)[]
        wave_direction?: (number | null)[]
    }
}

interface Props {
    latitude: number
    longitude: number
    facingDeg: number | null
    openMask: string | null
}

const FORECAST_TIME_ZONE = 'Europe/Madrid'

function localDate(date: Date): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: FORECAST_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).formatToParts(date)
    const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? ''
    return `${value('year')}-${value('month')}-${value('day')}`
}

function waveAtSpot(height: number | null, direction: number | null, facing: number | null, openMask: string | null): number | null {
    if (height == null || direction == null || facing == null) return null
    const normalizedDirection = ((direction % 360) + 360) % 360
    if (openMask) {
        const sector = Math.round(normalizedDirection / 5) % 72
        if (openMask[sector] !== '1') return 0
    }
    const difference = ((normalizedDirection - facing + 540) % 360) - 180
    if (Math.abs(difference) >= 90) return 0
    return height * Math.cos(difference * Math.PI / 180)
}

function todayMaxWave(data: MarineResponse['hourly'], facing: number | null, openMask: string | null): number | null {
    const { time, wave_height: heights, wave_direction: directions } = data ?? {}
    if (!time || !heights || !directions) return null

    const today = localDate(new Date())
    const waves: number[] = []
    for (let index = 0; index < time.length; index += 1) {
        const hour = Number(time[index]?.slice(11, 13))
        if (!time[index]?.startsWith(today) || hour < 9 || hour > 19) continue
        const wave = waveAtSpot(heights[index] ?? null, directions[index] ?? null, facing, openMask)
        if (wave != null && Number.isFinite(wave)) waves.push(wave)
    }
    return waves.length ? Math.max(...waves) : null
}

export default function SpotWaveForecast({ latitude, longitude, facingDeg, openMask }: Props) {
    const { t, i18n } = useTranslation()
    const [attempt, setAttempt] = useState(0)
    const [forecast, setForecast] = useState<ForecastState>({ status: 'loading' })

    useEffect(() => {
        const controller = new AbortController()
        const params = new URLSearchParams({
            latitude: String(latitude),
            longitude: String(longitude),
            hourly: 'wave_height,wave_direction',
            forecast_days: '3',
            timezone: FORECAST_TIME_ZONE,
        })

        fetch(`https://marine-api.open-meteo.com/v1/marine?${params}`, { signal: controller.signal })
            .then((response) => {
                if (!response.ok) throw new Error('Marine forecast request failed')
                return response.json() as Promise<MarineResponse>
            })
            .then((response) => {
                if (!controller.signal.aborted) setForecast({ status: 'ready', maxWaveM: todayMaxWave(response.hourly, facingDeg, openMask) })
            })
            .catch(() => {
                if (!controller.signal.aborted) setForecast({ status: 'error' })
            })

        return () => controller.abort()
    }, [attempt, facingDeg, latitude, longitude, openMask])

    const condition = forecast.status !== 'ready' || forecast.maxWaveM == null
        ? 'unavailable'
        : forecast.maxWaveM < 0.5 ? 'calm' : forecast.maxWaveM < 1 ? 'moderate' : 'rough'
    const waveText = forecast.status === 'ready' && forecast.maxWaveM != null
        ? new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(forecast.maxWaveM)
        : null

    return <section aria-labelledby="today-conditions-title" className="space-y-2 rounded-xl border border-white/15 bg-panel p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="today-conditions-title" className="text-xl font-semibold">{t('forecast.title')}</h2>
            {forecast.status === 'loading'
                ? <span role="status" className="text-sm text-white/75">{t('forecast.loading')}</span>
                : <span className={`rounded-full px-3 py-1 text-sm font-semibold ${condition === 'calm' ? 'bg-emerald-500/20 text-emerald-200' : condition === 'moderate' ? 'bg-amber-500/20 text-amber-100' : condition === 'rough' ? 'bg-rose-500/20 text-rose-200' : 'bg-white/10 text-white/75'}`}>
                    {t(`forecast.${condition}`)}
                </span>}
        </div>
        {forecast.status === 'ready' && waveText != null && <p>{t('forecast.maxWave', { height: waveText })}</p>}
        {(forecast.status === 'error' || condition === 'unavailable') && <div role="status" className="flex flex-wrap items-center gap-3">
            <span>{t('forecast.noData')}</span>
            <button type="button" className="min-h-11 underline" onClick={() => { setForecast({ status: 'loading' }); setAttempt((value) => value + 1) }}>{t('forecast.retry')}</button>
        </div>}
        <p className="text-sm text-white/70">{t('forecast.method')}</p>
        <p className="text-sm text-white/70">{t('forecast.source')} <a className="underline" href="https://open-meteo.com/en/docs/marine-weather-api" target="_blank" rel="noreferrer">Open-Meteo Marine</a></p>
    </section>
}
