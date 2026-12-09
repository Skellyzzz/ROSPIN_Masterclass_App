import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import PublicNavbar from '@/components/layout/PublicNavbar'
import { apiPost, ApiError } from '@/api/client'
import { useAuth, type AuthResult } from '@/auth/AuthContext'
import { PAGES } from '@/pages'

const inputClass = 'w-full rounded-xl border border-white/20 bg-night px-4 py-3 text-white placeholder:text-white/40 focus:border-aqua'
const buttonClass = 'w-full rounded-xl bg-sky px-6 py-3 font-semibold text-night hover:brightness-110 disabled:opacity-50'

function Card({ title, children }: { title: string; children: ReactNode }) {
    return (
        <>
            <PublicNavbar />
            <main className="hero-sea px-4 py-12 sm:px-6 sm:py-20">
                <div className="mx-auto w-full max-w-md rounded-2xl border border-white/10 bg-panel/90 p-6 shadow-2xl shadow-black/40 sm:p-8">
                    <h1 className="font-display text-3xl font-bold">{title}</h1>
                    {children}
                </div>
            </main>
        </>
    )
}

function Notice({ error, children }: { error?: boolean; children: ReactNode }) {
    return <p role={error ? 'alert' : 'status'} className={`mt-6 rounded-xl border p-4 text-sm ${error ? 'border-warn/50 bg-warn/10' : 'border-aqua/40 bg-aqua/10'}`}>{children}</p>
}

/** The token from an email link. It is taken out of the address bar at once, so it is not left in the history
 * or sent on as a Referer. */
function useLinkToken(): string {
    const [params, setParams] = useSearchParams()
    const [token] = useState(() => params.get('token') ?? '')
    useEffect(() => {
        if (params.has('token')) setParams({}, { replace: true })
    }, [params, setParams])
    return token
}

function failure(error: unknown, t: TFunction): string {
    return error instanceof ApiError ? error.message : t('auth.failed')
}

export function ForgotPasswordPage() {
    const { t } = useTranslation()
    const [email, setEmail] = useState('')
    const [error, setError] = useState('')
    const [sent, setSent] = useState(false)
    const [loading, setLoading] = useState(false)

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (loading) return
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
            setError(t('auth.emailInvalid'))
            return
        }
        setError('')
        setLoading(true)
        try {
            await apiPost('/api/auth/forgot-password', { email: email.trim() })
            setSent(true)
        } catch (err) {
            setError(failure(err, t))
        } finally {
            setLoading(false)
        }
    }

    return (
        <Card title={t('accountEmail.forgotTitle')}>
            {sent ? <>
                <Notice>{t('accountEmail.forgotSent', { email: email.trim() })}</Notice>
                <p className="mt-6 text-center"><Link to={PAGES.login} className="font-semibold text-aqua underline underline-offset-4">{t('accountEmail.backToSignIn')}</Link></p>
            </> : <>
                <p className="mt-3 text-white/75">{t('accountEmail.forgotIntro')}</p>
                <form className="mt-8 space-y-5" noValidate onSubmit={submit}>
                    <div>
                        <label htmlFor="email" className="mb-2 block font-semibold">{t('auth.email')}</label>
                        <input id="email" type="email" autoComplete="email" value={email} required className={inputClass}
                            onChange={(event) => { setEmail(event.target.value); setError('') }}
                            aria-invalid={!!error} aria-describedby={error ? 'email-error' : undefined} />
                        {error && <p id="email-error" className="mt-1 text-sm text-danger">{error}</p>}
                    </div>
                    <button type="submit" disabled={loading} className={buttonClass}>{t(loading ? 'auth.wait' : 'accountEmail.sendLink')}</button>
                </form>
                <p className="mt-6 text-center text-white/75">{t('accountEmail.remembered')}<Link to={PAGES.login} className="font-semibold text-aqua underline underline-offset-4">{t('auth.signIn')}</Link></p>
            </>}
        </Card>
    )
}

export function ResetPasswordPage() {
    const token = useLinkToken()
    const { t } = useTranslation()
    const { login } = useAuth()
    const navigate = useNavigate()
    const [password, setPassword] = useState('')
    const [confirm, setConfirm] = useState('')
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (loading) return
        if (password.length < 8) return setError(t('auth.passwordShort'))
        if (password !== confirm) return setError(t('auth.mismatch'))
        setError('')
        setLoading(true)
        try {
            login(await apiPost<AuthResult>('/api/auth/reset-password', { token, new_password: password }))
            navigate('/dashboard', { replace: true })
        } catch (err) {
            setError(failure(err, t))
            setLoading(false)
        }
    }

    if (!token) return (
        <Card title={t('accountEmail.resetTitle')}>
            <Notice error>{t('accountEmail.resetIncomplete')}</Notice>
            <p className="mt-6 text-center"><Link to={PAGES.forgotPassword} className="font-semibold text-aqua underline underline-offset-4">{t('accountEmail.sendNewLink')}</Link></p>
        </Card>
    )
    return (
        <Card title={t('accountEmail.chooseTitle')}>
            <p className="mt-3 text-white/75">{t('accountEmail.chooseIntro')}</p>
            <form className="mt-8 space-y-5" noValidate onSubmit={submit}>
                <div>
                    <label htmlFor="new-password" className="mb-2 block font-semibold">{t('accountEmail.newPassword')}</label>
                    <input id="new-password" type="password" autoComplete="new-password" value={password} required className={inputClass}
                        onChange={(event) => { setPassword(event.target.value); setError('') }} />
                    <p className="mt-1 text-sm text-white/65">{t('auth.passwordHint')}</p>
                </div>
                <div>
                    <label htmlFor="confirm-password" className="mb-2 block font-semibold">{t('accountEmail.confirmNewPassword')}</label>
                    <input id="confirm-password" type="password" autoComplete="new-password" value={confirm} required className={inputClass}
                        onChange={(event) => { setConfirm(event.target.value); setError('') }} />
                </div>
                {error && <p role="alert" className="rounded-xl border border-warn/50 bg-warn/10 p-4 text-sm">{error}{' '}
                    {error.includes('link') && <Link to={PAGES.forgotPassword} className="font-semibold text-aqua underline underline-offset-4">{t('accountEmail.sendNewLink')}</Link>}</p>}
                <button type="submit" disabled={loading} className={buttonClass}>{t(loading ? 'auth.wait' : 'accountEmail.saveNew')}</button>
            </form>
        </Card>
    )
}

export function VerifyEmailPage() {
    const token = useLinkToken()
    const { user, updateUser } = useAuth()
    const { t } = useTranslation()
    const [state, setState] = useState<'working' | 'done' | 'failed'>(token ? 'working' : 'failed')
    const [error, setError] = useState(token ? '' : 'incomplete')
    const started = useRef(false)

    useEffect(() => {
        if (!token || started.current) return
        started.current = true
        apiPost('/api/auth/verify-email', { token })
            .then(() => setState('done'))
            .catch((err) => { setError(err instanceof ApiError ? err.message : 'failed'); setState('failed') }) // translated when shown
    }, [token])

    // If this browser is signed in, the banner asking to confirm should go away.
    useEffect(() => {
        const current = sessionStorage.getItem('access_token')
        if (state === 'done' && user && !user.email_verified && current) updateUser({ ...user, email_verified: true }, current)
    }, [state, user, updateUser])

    return (
        <Card title={t('accountEmail.verifyTitle')}>
            {state === 'working' && <Notice>{t('accountEmail.verifying')}</Notice>}
            {state === 'done' && <Notice>{t('accountEmail.verified')}</Notice>}
            {state === 'failed' && <Notice error>{error === 'incomplete' ? t('accountEmail.verifyIncomplete') : error === 'failed' ? t('auth.failed') : error} {user && t('accountEmail.verifyFromBanner')}</Notice>}
            <p className="mt-6 text-center">
                <Link to={user ? '/dashboard' : PAGES.login} className="font-semibold text-aqua underline underline-offset-4">{user ? t('accountEmail.goDashboard') : t('auth.signIn')}</Link>
            </p>
        </Card>
    )
}
