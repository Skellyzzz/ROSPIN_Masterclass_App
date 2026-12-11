import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { BookOpen, Heart, LayoutDashboard, LogOut, Map, Menu, Settings, UserRound, X, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import Logo from '@/components/ui/Logo'
import LanguageSwitch from '@/components/ui/LanguageSwitch'
import { useAuth } from '@/auth/AuthContext'
import EmailBanner from '@/components/auth/EmailBanner'
import { PAGES } from '@/pages'

type NavigationItem = { label: 'nav.dashboard' | 'nav.map' | 'nav.favourites' | 'nav.preferences' | 'nav.howItWorks'; path: string; icon: LucideIcon; end?: boolean }
const navigation: NavigationItem[] = [
    { label: 'nav.dashboard', path: '/dashboard', icon: LayoutDashboard, end: true },
    { label: 'nav.map', path: '/map', icon: Map },
    { label: 'nav.favourites', path: PAGES.favourites, icon: Heart },
    { label: 'nav.preferences', path: PAGES.preferences, icon: Settings },
    { label: 'nav.howItWorks', path: PAGES.howItWorks, icon: BookOpen },
]

export default function AuthenticatedLayout() {
    const [open, setOpen] = useState(false)
    const { t } = useTranslation()
    const buttonRef = useRef<HTMLButtonElement>(null)
    const closeRef = useRef<HTMLButtonElement>(null)
    const drawerRef = useRef<HTMLElement>(null)
    const location = useLocation()
    const navigate = useNavigate()
    const { user, logout } = useAuth()

    useEffect(() => {
        if (!open) return
        closeRef.current?.focus()
        function onKeyDown(event: KeyboardEvent) {
            if (event.key === 'Escape') {
                setOpen(false)
                buttonRef.current?.focus()
            } else if (event.key === 'Tab') {
                const elements = drawerRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
                if (!elements?.length) return
                const first = elements[0]
                const last = elements[elements.length - 1]
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
            }
        }
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
    }, [open])

    useEffect(() => {
        setOpen((wasOpen) => {
            if (wasOpen) buttonRef.current?.focus()
            return false
        })
    }, [location])

    function closeMenu() {
        setOpen(false)
        buttonRef.current?.focus()
    }

    const name = user ? [user.first_name, user.last_name].filter(Boolean).join(' ') : ''
    const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('')
    const linkClass = ({ isActive }: { isActive: boolean }) => `flex min-h-11 items-center gap-3 rounded-xl px-3 py-2 font-semibold transition-colors ${isActive ? 'bg-aqua/20 text-aqua' : 'text-white/85 hover:bg-white/10 hover:text-white'}`

    return (
        <div className="min-h-screen bg-night">
            <a href="#main-content" className="fixed left-2 top-2 z-[80] -translate-y-24 rounded bg-white px-4 py-3 text-night focus:translate-y-0">{t('nav.skip')}</a>
            <header className="flex h-16 items-center justify-between border-b border-white/10 bg-panel px-4 lg:hidden">
                <NavLink to="/dashboard" className="flex items-center gap-2 font-display font-bold"><Logo /> DiveSpot</NavLink>
                <div className="flex items-center gap-2"><LanguageSwitch />
                    <button ref={buttonRef} type="button" aria-label={t('nav.openMenu')} aria-expanded={open} aria-controls="authenticated-sidebar" onClick={() => setOpen(true)} className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-white/10"><Menu aria-hidden="true" /></button></div>
            </header>
            {open && <button type="button" aria-label={t('nav.closeBackdrop')} onClick={closeMenu} className="fixed inset-0 z-40 bg-black/70 lg:hidden" tabIndex={-1} />}
            <aside ref={drawerRef} id="authenticated-sidebar" aria-label={t('nav.account')} className={`fixed inset-y-0 left-0 z-50 flex w-[min(18rem,calc(100vw-2rem))] flex-col overflow-y-auto border-r border-white/10 bg-panel p-4 shadow-xl transition-transform lg:visible lg:w-72 lg:translate-x-0 ${open ? 'visible translate-x-0' : 'invisible -translate-x-full'}`}>
                <div className="mb-8 flex items-center justify-between">
                    <NavLink to="/dashboard" className="flex items-center gap-2 font-display text-xl font-bold"><Logo /> DiveSpot</NavLink>
                    <button ref={closeRef} type="button" aria-label={t('nav.closeMenu')} onClick={closeMenu} className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-white/10 lg:hidden"><X aria-hidden="true" /></button>
                </div>
                <nav aria-label={t('nav.main')} className="space-y-1">
                    {navigation.map(({ label, path, icon: Icon, end }) => path === '/map' && location.pathname === '/spot'
                        ? <Link key={path} to={path} aria-current="page" className={linkClass({ isActive: true })}><Icon size={20} aria-hidden="true" /><span>{t(label)}</span></Link>
                        : <NavLink key={path} to={path} end={end} className={linkClass}><Icon size={20} aria-hidden="true" /><span>{t(label)}</span></NavLink>)}
                </nav>
                <div className="mt-auto border-t border-white/10 pt-4">
                    {user && <div className="mb-3 flex min-w-0 items-center gap-3 px-2"><span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-aqua/20 font-bold text-aqua">{initials}</span><div className="min-w-0"><p className="truncate font-semibold">{name}</p><p className="truncate text-sm text-white/75">{user.email}</p></div></div>}
                    <NavLink to="/profile" className={linkClass}><UserRound size={20} aria-hidden="true" />{t('nav.profile')}</NavLink>
                    <button type="button" onClick={() => { logout(); navigate('/login', { replace: true }) }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left font-semibold text-white/85 hover:bg-white/10 hover:text-white"><LogOut size={20} aria-hidden="true" />{t('nav.logout')}</button>
                </div>
            </aside>
            <main id="main-content" tabIndex={-1} className={`hero-sea min-w-0 lg:ml-72 ${location.pathname === '/map' ? 'flex h-[calc(100dvh-4rem)] min-h-0 flex-col overflow-hidden p-3 lg:h-dvh' : 'min-h-[calc(100vh-4rem)] p-4 sm:p-8 lg:min-h-screen lg:p-10'}`}><div className="mb-4 hidden shrink-0 justify-end lg:flex"><LanguageSwitch /></div><EmailBanner /><Outlet /></main>
        </div>
    )
}