import { useEffect, useState, type FormEvent } from 'react'
import { Compass, Footprints, Mountain, Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { getSpots } from '@/api/spots'
import { getPreferences, savePreferences, type Level } from '@/api/preferences'

const MAX_HEIGHT = 100 // the API's limit, in metres
type Heights = { status: 'loading' | 'error' | 'empty' } | { status: 'ready'; min: number; max: number }
const levels: { id: Level; icon: typeof Compass }[] = [
    { id: 'beginner', icon: Compass }, { id: 'intermediate', icon: Mountain }, { id: 'advanced', icon: Sparkles },
]
const card = 'min-w-0 rounded-2xl border border-white/10 bg-panel/90 p-5 shadow-lg sm:p-6'
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua'

export default function PreferencesPage() {
    const { t, i18n } = useTranslation()
    const [level, setLevel] = useState<Level | null>(null)
    const [height, setHeight] = useState<number | null>(null)
    const [walking, setWalking] = useState('')
    const [heights, setHeights] = useState<Heights>({ status: 'loading' })
    const [attempt, setAttempt] = useState(0)
    const [loaded, setLoaded] = useState<'loading' | 'ready' | 'error'>('loading')
    const [saving, setSaving] = useState(false)
    const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
    useEffect(() => {
        const controller = new AbortController()
        getPreferences(controller.signal).then((saved) => {
            if (controller.signal.aborted) return
            setLevel(saved.level)
            setHeight(saved.max_height_m)
            setWalking(saved.max_walk_m === null ? '' : String(saved.max_walk_m))
            setLoaded('ready')
        }).catch(() => { if (!controller.signal.aborted) setLoaded('error') })
        return () => controller.abort()
    }, [attempt])
    useEffect(() => {
        const controller = new AbortController()
        void getSpots({}, controller.signal).then(({ features }) => {
            if (controller.signal.aborted) return
            const values = features.map((spot) => spot.properties.height_m).filter(Number.isFinite)
            if (!values.length) { setHeights({ status: 'empty' }); return }
            setHeights({ status: 'ready', min: Math.min(...values), max: Math.min(MAX_HEIGHT, Math.max(...values)) })
        }).catch(() => { if (!controller.signal.aborted) setHeights({ status: 'error' }) })
        return () => controller.abort()
    }, [attempt])
    const formatted = (value: number) => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 2 }).format(value)
    const heightValue = heights.status === 'ready' ? Math.min(heights.max, Math.max(heights.min, height ?? heights.max)) : null

    function change<T>(set: (value: T) => void) {
        return (value: T) => { set(value); setMessage(null) }
    }

    async function save(event: FormEvent) {
        event.preventDefault()
        if (saving) return
        const walk = walking.trim() === '' ? null : Number(walking)
        if (walk !== null && (!Number.isFinite(walk) || walk < 0)) {
            setMessage({ ok: false, text: t('preferences.saveError') })
            return
        }
        setSaving(true)
        setMessage(null)
        try {
            const saved = await savePreferences({ level, max_height_m: height, max_walk_m: walk })
            setHeight(saved.max_height_m)
            setMessage({ ok: true, text: t('preferences.saved') })
        } catch {
            setMessage({ ok: false, text: t('preferences.saveError') })
        } finally {
            setSaving(false)
        }
    }

    if (loaded === 'loading') return <p role="status">{t('common.loading')}</p>
    if (loaded === 'error') return <div className="mx-auto max-w-7xl"><p role="alert">{t('preferences.loadError')}</p><button type="button" className={`mt-2 min-h-11 rounded-lg border border-aqua px-4 ${focus}`} onClick={() => { setLoaded('loading'); setAttempt((n) => n + 1) }}>{t('preferences.retry')}</button></div>

    return <form noValidate onSubmit={save} className="mx-auto max-w-7xl space-y-6">
        <header><h1 className="font-display text-3xl font-bold sm:text-4xl">{t('preferences.title')}</h1><p className="mt-2 text-white/80">{t('preferences.subtitle')}</p></header>
        <section className={card} aria-labelledby="experience-heading">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="experience-heading" className="font-display text-xl font-bold">{t('preferences.experience')}</h2>{level !== null && <button type="button" aria-label={t('preferences.clearLevel')} className={`min-h-11 rounded-lg px-3 text-aqua underline ${focus}`} onClick={() => change(setLevel)(null)}>{t('preferences.clear')}</button>}</div>
            <div role="radiogroup" aria-labelledby="experience-heading" className="mt-4 grid gap-3 md:grid-cols-3">
                {levels.map(({ id, icon: Icon }) => <label key={id} className={`relative flex min-h-24 cursor-pointer gap-4 rounded-xl border p-4 transition-colors hover:bg-white/10 ${level === id ? 'border-aqua bg-aqua/10' : 'border-white/20 bg-white/5'}`}>
                    <input type="radio" name="experience" value={id} checked={level === id} onChange={() => change(setLevel)(id)} className="mt-1 h-5 w-5 accent-aqua" />
                    <Icon aria-hidden="true" className="shrink-0 text-aqua" size={22} />
                    <span><span className="block font-bold">{t(`preferences.${id}`)}</span><span className="mt-1 block text-sm text-white/80">{t(`preferences.${id}Description`)}</span></span>
                </label>)}
            </div>
        </section>
        <div className="grid min-w-0 gap-6 lg:grid-cols-2">
            <section className={card} aria-labelledby="height-heading">
                <h2 id="height-heading" className="flex items-center gap-2 font-display text-xl font-bold"><Mountain aria-hidden="true" className="text-aqua" size={20} />{t('preferences.height')}</h2>
                <p className="mt-2 text-sm text-white/80">{t('preferences.heightHelp')}</p>
                {heights.status === 'loading' && <p role="status" className="mt-4">{t('preferences.loading')}</p>}
                {heights.status === 'error' && <div className="mt-4"><p role="alert">{t('preferences.error')}</p><button className={`mt-2 min-h-11 rounded-lg border border-aqua px-4 ${focus}`} onClick={() => { setHeights({ status: 'loading' }); setAttempt((n) => n + 1) }}>{t('preferences.retry')}</button></div>}
                {heights.status === 'empty' && <p className="mt-4">{t('preferences.empty')}</p>}
                {heights.status === 'ready' && heightValue !== null && <div className="mt-5"><div className="flex flex-wrap items-center justify-between gap-2"><output htmlFor="preference-height" className="text-2xl font-bold text-aqua">{height === null ? t('preferences.noLimit') : t('preferences.meters', { value: formatted(heightValue) })}</output>{height !== null && <button type="button" className={`min-h-11 rounded-lg px-3 text-aqua underline ${focus}`} onClick={() => change(setHeight)(null)}>{t('preferences.clear')}</button>}</div><input id="preference-height" aria-labelledby="height-heading" type="range" min={heights.min} max={heights.max} step="any" value={heightValue} onChange={(event) => change(setHeight)(Number(event.target.value))} className={`mt-3 block min-h-11 w-full accent-aqua ${focus}`} /><div className="flex justify-between text-sm text-white/80"><span>{t('preferences.meters', { value: formatted(heights.min) })}</span><span>{t('preferences.meters', { value: formatted(heights.max) })}</span></div></div>}
            </section>
            <section className={card} aria-labelledby="walking-heading">
                <h2 id="walking-heading" className="flex items-center gap-2 font-display text-xl font-bold"><Footprints aria-hidden="true" className="text-aqua" size={20} />{t('preferences.walking')}</h2>
                <p id="walking-help" className="mt-2 text-sm text-white/80">{t('preferences.walkingHelp')}</p>
                <input aria-labelledby="walking-heading" aria-describedby="walking-help" type="number" min="0" step="any" value={walking} onChange={(event) => change(setWalking)(event.target.value)} className={`mt-5 min-h-11 w-full rounded-lg border border-white/20 bg-white/5 px-3 text-white ${focus}`} />
            </section>
        </div>
        {message && <p role={message.ok ? 'status' : 'alert'} className={`rounded-xl border p-4 text-sm ${message.ok ? 'border-aqua/40 bg-aqua/10' : 'border-warn/50 bg-warn/10'}`}>{message.text}</p>}
        <button type="submit" disabled={saving} className="min-h-11 rounded-xl bg-aqua px-6 font-bold text-slate-950 hover:brightness-110 disabled:opacity-50">{t(saving ? 'preferences.saving' : 'preferences.save')}</button>
    </form>
}