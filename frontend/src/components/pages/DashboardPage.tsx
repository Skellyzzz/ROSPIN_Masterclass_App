import { MapPin, ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/auth/AuthContext'
import { getDashboardStats, getRecommendations } from '@/services/dashboard'
import type { Preferences } from '@/api/preferences'
import { PAGES } from '@/pages'
import { useDashboardSection } from './useDashboardSection'
import type { ReactNode } from 'react'

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })

const card = 'min-w-0 rounded-2xl border border-white/10 bg-panel/90 p-5 shadow-lg'
const badge = 'rounded-full border border-white/30 px-2 py-1 text-xs font-semibold text-white'

function Section({ id, title, link, children }: { id: string; title: string; link?: string; children: ReactNode }) {
    const { t } = useTranslation()
    return <section aria-labelledby={id} className={card}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <h2 id={id} className="font-display text-xl font-bold">{title}</h2>
            {link && <Link to={link} className="inline-flex min-h-11 items-center gap-1 font-semibold text-aqua hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua">{t('dashboard.viewAll')} <ArrowRight size={16} aria-hidden="true" /></Link>}
        </div>
        {children}
    </section>
}

function Content<T>({ section, empty, children }: { section: ReturnType<typeof useDashboardSection<T>>; empty: (data: T) => boolean; children: (data: T) => ReactNode }) {
    const { t } = useTranslation()
    if (section.state.status === 'loading') return <div role="status" className="animate-pulse rounded-xl bg-white/10 p-4 text-white/80">{t('dashboard.loading')}</div>
    if (section.state.status === 'error') return <div><p role="alert" className="text-white">{t('dashboard.error')}</p><button type="button" onClick={section.retry} className="mt-2 min-h-11 rounded-lg border border-aqua px-4 font-semibold text-aqua focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua">{t('dashboard.retry')}</button></div>
    if (empty(section.state.data)) return <p className="text-white/80">{t('dashboard.empty')}</p>
    return children(section.state.data)
}

export default function DashboardPage() {
    const { t } = useTranslation()
    const { user, loading } = useAuth()
    const stats = useDashboardSection(getDashboardStats)
    const spots = useDashboardSection(getRecommendations)
    const preferences = spots.state.status === 'success' ? spots.state.data.preferences : null

    function summary(saved: Preferences) {
        return [saved.level && t(`preferences.${saved.level}`), saved.max_height_m !== null && t('dashboard.upTo', { value: number.format(saved.max_height_m) })]
            .filter(Boolean).join(' · ')
    }

    return <div className="mx-auto max-w-7xl space-y-6">
        <header><p className="mb-2 text-sm font-bold uppercase tracking-widest text-aqua">{t('dashboard.overview')}</p><h1 className="font-display text-3xl font-bold sm:text-4xl">{!loading && user?.first_name ? t('dashboard.welcomeBack', { name: user.first_name }) : t('dashboard.welcome')}</h1><p className="mt-2 text-white/80">{t('dashboard.subtitle')}</p></header>
        <Section id="dashboard-stats" title={t('dashboard.statistics')}>
            <Content section={stats} empty={() => false}>{(data) => <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                    { label: t('dashboard.totalSpots'), value: data.totalSpots },
                    { label: t('safety.promising'), value: data.bySafety.promising },
                    { label: t('safety.caution'), value: data.bySafety.caution },
                    { label: t('safety.unsafe'), value: data.bySafety.unsafe },
                ].map(({ label, value }) => <li key={label} className="min-w-0 rounded-xl bg-white/5 p-4"><div className="flex items-start justify-between gap-2"><p className="text-sm font-semibold text-white/80">{label}</p><MapPin size={20} className="shrink-0 text-aqua" aria-hidden="true" /></div><p className="mt-3 text-3xl font-bold">{number.format(value)}</p></li>)}
            </ul>}</Content>
        </Section>
        <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-2">
            <Section id="dashboard-spots" title={t(preferences ? 'dashboard.recommended' : 'dashboard.locations')} link="/map">
                {spots.state.status === 'success' && <p className="-mt-3 mb-4 text-sm text-white/75">
                    {preferences ? t('dashboard.basedOn', { summary: summary(preferences) }) : t('dashboard.setPreferences')}{' '}
                    <Link to={PAGES.preferences} className="font-semibold text-aqua underline underline-offset-4">{preferences ? t('dashboard.change') : t('nav.preferences')}</Link>
                </p>}
                <Content section={spots} empty={(data) => !data.spots.length && !data.preferences}>{(data) => !data.spots.length ? <p className="text-white/80">{t('dashboard.noMatches')}</p> : <ul className="space-y-3">{data.spots.slice(0, 4).map((spot) => {
                    const name = spot.name ?? t('dashboard.spot', { id: number.format(spot.id) })
                    return <li key={spot.id}><Link to={`${PAGES.spot}?id=${encodeURIComponent(spot.id)}`} aria-label={t('dashboard.openSpot', { spot: name })}
                        className="block rounded-xl bg-white/5 p-4 transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua">
                        <div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">{name}</h3><span className={badge}>{t(`safety.${spot.safety}`)}</span></div>
                        <p className="mt-1 text-sm text-white/80">{t('dashboard.coordinates', { lat: number.format(spot.location[1]), lon: number.format(spot.location[0]) })}</p>
                        <p className="mt-2 text-sm">{number.format(spot.heightM)} m · {t('dashboard.difficulty', { difficulty: number.format(spot.difficulty) })}</p>
                    </Link></li>
                })}</ul>}</Content>
            </Section>
        </div>
    </div>
}