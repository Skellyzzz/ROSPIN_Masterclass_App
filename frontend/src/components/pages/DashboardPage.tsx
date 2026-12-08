import { AlertTriangle, Droplets, MapPin, Waves, ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/auth/AuthContext'
import { dashboardFlags, getDashboardStats, getFeaturedSpots, getWaterQualityObservations, getOilSpillDetections, getRecentAlerts } from '@/services/dashboard'
import { useDashboardSection } from './useDashboardSection'
import type { ReactNode } from 'react'

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 })
const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })

function relativeDate(value: string) {
    const seconds = (new Date(value).getTime() - Date.now()) / 1000
    const units: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60]]
    const [unit, size] = units.find(([, amount]) => Math.abs(seconds) >= amount) ?? ['second', 1]
    return relative.format(Math.round(seconds / size), unit)
}

const card = 'min-w-0 rounded-2xl border border-white/10 bg-panel/90 p-5 shadow-lg'
const badge = 'rounded-full border border-white/30 px-2 py-1 text-xs font-semibold text-white'

function Section({ id, title, sample, link, children }: { id: string; title: string; sample: boolean; link?: string; children: ReactNode }) {
    return <section aria-labelledby={id} className={card}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2"><h2 id={id} className="font-display text-xl font-bold">{title}</h2>{sample && <span className={badge}>Sample data</span>}</div>
            {link && <Link to={link} className="inline-flex min-h-11 items-center gap-1 font-semibold text-aqua hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua">View all <ArrowRight size={16} aria-hidden="true" /></Link>}
        </div>
        {children}
    </section>
}

function Content<T>({ section, empty, children }: { section: ReturnType<typeof useDashboardSection<T>>; empty: (data: T) => boolean; children: (data: T) => ReactNode }) {
    if (section.state.status === 'loading') return <div role="status" className="animate-pulse rounded-xl bg-white/10 p-4 text-white/80">Loading...</div>
    if (section.state.status === 'error') return <div><p role="alert" className="text-white">Unable to load data.</p><button type="button" onClick={section.retry} className="mt-2 min-h-11 rounded-lg border border-aqua px-4 font-semibold text-aqua focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua">Retry</button></div>
    if (empty(section.state.data)) return <p className="text-white/80">No data available.</p>
    return children(section.state.data)
}

export default function DashboardPage() {
    const { user, loading } = useAuth()
    const stats = useDashboardSection(getDashboardStats)
    const spots = useDashboardSection(getFeaturedSpots)
    const water = useDashboardSection(getWaterQualityObservations)
    const oil = useDashboardSection(getOilSpillDetections)
    const alerts = useDashboardSection(getRecentAlerts)
    const sampleStats = stats.state.status === 'success' ? Object.values(stats.state.data.sources).includes('mock') : dashboardFlags.useMockSpots || dashboardFlags.useMockWaterQuality || dashboardFlags.useMockOilSpills || dashboardFlags.useMockAlerts

    return <div className="mx-auto max-w-7xl space-y-6">
        <header><p className="mb-2 text-sm font-bold uppercase tracking-widest text-aqua">Your overview</p><h1 className="font-display text-3xl font-bold sm:text-4xl">{!loading && user?.first_name ? `Welcome back, ${user.first_name}` : 'Welcome to DiveSpot'}</h1><p className="mt-2 text-white/80">Explore locations and keep an eye on environmental conditions.</p></header>
        <Section id="dashboard-stats" title="Summary statistics" sample={sampleStats}>
            <Content section={stats} empty={() => false}>{(data) => <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                    { label: 'Cliff jumping spots', value: data.totalSpots, source: data.sources.totalSpots, Icon: MapPin },
                    { label: 'Water quality observations', value: data.waterQualityObservations, source: data.sources.waterQualityObservations, Icon: Droplets },
                    { label: 'Potential oil spill detections', value: data.potentialOilSpillDetections, source: data.sources.potentialOilSpillDetections, Icon: Waves },
                    { label: 'Active alerts', value: data.activeAlerts, source: data.sources.activeAlerts, Icon: AlertTriangle },
                ].map(({ label, value, source, Icon }) => <li key={label} className="min-w-0 rounded-xl bg-white/5 p-4"><div className="flex items-start justify-between gap-2"><p className="text-sm font-semibold text-white/80">{label}</p><Icon size={20} className="shrink-0 text-aqua" aria-hidden="true" /></div><p className="mt-3 text-3xl font-bold">{number.format(value)}</p>{source === 'mock' && <p className="mt-1 text-xs text-white/80">Sample data</p>}</li>)}
            </ul>}</Content>
        </Section>
        <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-2">
            <Section id="dashboard-spots" title="Cliff jumping locations" sample={dashboardFlags.useMockSpots} link="/spots">
                <Content section={spots} empty={(data) => !data.length}>{(data) => <ul className="space-y-3">{data.slice(0, 4).map((spot) => <li key={spot.id} className="rounded-xl bg-white/5 p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">{spot.name ?? `Spot ${number.format(spot.id)}`}</h3><span className={badge}>{spot.safety}</span></div><p className="mt-1 text-sm text-white/80">{number.format(spot.location[1])}, {number.format(spot.location[0])}</p><p className="mt-2 text-sm">{number.format(spot.heightM)} m · Difficulty {number.format(spot.difficulty)}</p></li>)}</ul>}</Content>
            </Section>
            <Section id="dashboard-water" title="Water quality observations" sample={dashboardFlags.useMockWaterQuality} link="/water-quality">
                <Content section={water} empty={(data) => !data.length}>{(data) => <ul className="space-y-3">{data.map((item) => <li key={item.id} className="rounded-xl bg-white/5 p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">{item.location}</h3><span className={`${badge} ${item.quality === 'good' ? 'bg-emerald-900' : item.quality === 'moderate' ? 'bg-amber-900' : 'bg-red-900'}`}>Quality: {item.quality}</span></div><p className="mt-1 text-sm text-white/80">{date.format(new Date(item.date))}</p><p className="mt-2 text-sm">pH: {item.measurements.ph == null ? '—' : number.format(item.measurements.ph)} · Oxygen: {item.measurements.dissolvedOxygenMgL == null ? '—' : number.format(item.measurements.dissolvedOxygenMgL)} mg/L · Temperature: {item.measurements.temperatureC == null ? '—' : number.format(item.measurements.temperatureC)} °C</p></li>)}</ul>}</Content>
            </Section>
            <Section id="dashboard-oil" title="Potential oil spill detections" sample={dashboardFlags.useMockOilSpills} link="/oil-spill">
                <Content section={oil} empty={(data) => !data.length}>{(data) => <ul className="space-y-3">{data.map((item) => <li key={item.id} className="rounded-xl bg-white/5 p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">{item.location}</h3><span className={badge}>Status: {item.status}</span></div><p className="mt-1 text-sm text-white/80">{date.format(new Date(item.date))}</p><p className="mt-2 text-sm">Confidence: {percent.format(item.confidence)}</p></li>)}</ul>}</Content>
            </Section>
            <Section id="dashboard-alerts" title="Recent environmental alerts" sample={dashboardFlags.useMockAlerts}>
                <Content section={alerts} empty={(data) => !data.length}>{(data) => <ul className="space-y-3">{[...data].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).map((item) => <li key={item.id} className="rounded-xl bg-white/5 p-4"><div className="flex flex-wrap justify-between gap-2"><h3 className="font-bold">{item.title}</h3><span className={badge}>Severity: {item.severity}</span></div><p className="mt-1 text-sm text-white/80">{item.source} · <time dateTime={item.date}>{relativeDate(item.date)}</time></p><p className="mt-2 text-sm">{item.description}</p></li>)}</ul>}</Content>
            </Section>
        </div>
    </div>
}