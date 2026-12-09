import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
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

function failure(error: unknown): string {
    return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.'
}

export function ForgotPasswordPage() {
    const [email, setEmail] = useState('')
    const [error, setError] = useState('')
    const [sent, setSent] = useState(false)
    const [loading, setLoading] = useState(false)

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (loading) return
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
            setError('Enter a valid email address.')
            return
        }
        setError('')
        setLoading(true)
        try {
            await apiPost('/api/auth/forgot-password', { email: email.trim() })
            setSent(true)
        } catch (err) {
            setError(failure(err))
        } finally {
            setLoading(false)
        }
    }

    return (
        <Card title="Forgot your password?">
            {sent ? <>
                <Notice>If an account uses <strong>{email.trim()}</strong>, we sent it a link to choose a new password. It works for 30 minutes. Check your spam folder too.</Notice>
                <p className="mt-6 text-center"><Link to={PAGES.login} className="font-semibold text-aqua underline underline-offset-4">Back to sign in</Link></p>
            </> : <>
                <p className="mt-3 text-white/75">Enter your account's email and we'll send you a link to choose a new password.</p>
                <form className="mt-8 space-y-5" noValidate onSubmit={submit}>
                    <div>
                        <label htmlFor="email" className="mb-2 block font-semibold">Email</label>
                        <input id="email" type="email" autoComplete="email" value={email} required className={inputClass}
                            onChange={(event) => { setEmail(event.target.value); setError('') }}
                            aria-invalid={!!error} aria-describedby={error ? 'email-error' : undefined} />
                        {error && <p id="email-error" className="mt-1 text-sm text-danger">{error}</p>}
                    </div>
                    <button type="submit" disabled={loading} className={buttonClass}>{loading ? 'Please wait…' : 'Send reset link'}</button>
                </form>
                <p className="mt-6 text-center text-white/75">Remembered it? <Link to={PAGES.login} className="font-semibold text-aqua underline underline-offset-4">Sign in</Link></p>
            </>}
        </Card>
    )
}

export function ResetPasswordPage() {
    const token = useLinkToken()
    const { login } = useAuth()
    const navigate = useNavigate()
    const [password, setPassword] = useState('')
    const [confirm, setConfirm] = useState('')
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (loading) return
        if (password.length < 8) return setError('Use at least 8 characters.')
        if (password !== confirm) return setError('Passwords do not match.')
        setError('')
        setLoading(true)
        try {
            login(await apiPost<AuthResult>('/api/auth/reset-password', { token, new_password: password }))
            navigate('/dashboard', { replace: true })
        } catch (err) {
            setError(failure(err))
            setLoading(false)
        }
    }

    if (!token) return (
        <Card title="Reset your password">
            <Notice error>This link is incomplete. Open the link from the email again, or ask for a new one.</Notice>
            <p className="mt-6 text-center"><Link to={PAGES.forgotPassword} className="font-semibold text-aqua underline underline-offset-4">Send a new link</Link></p>
        </Card>
    )
    return (
        <Card title="Choose a new password">
            <p className="mt-3 text-white/75">After this you'll be signed in, and signed out everywhere else.</p>
            <form className="mt-8 space-y-5" noValidate onSubmit={submit}>
                <div>
                    <label htmlFor="new-password" className="mb-2 block font-semibold">New password</label>
                    <input id="new-password" type="password" autoComplete="new-password" value={password} required className={inputClass}
                        onChange={(event) => { setPassword(event.target.value); setError('') }} />
                    <p className="mt-1 text-sm text-white/65">Use at least 8 characters.</p>
                </div>
                <div>
                    <label htmlFor="confirm-password" className="mb-2 block font-semibold">Confirm new password</label>
                    <input id="confirm-password" type="password" autoComplete="new-password" value={confirm} required className={inputClass}
                        onChange={(event) => { setConfirm(event.target.value); setError('') }} />
                </div>
                {error && <p role="alert" className="rounded-xl border border-warn/50 bg-warn/10 p-4 text-sm">{error}{' '}
                    {error.includes('link') && <Link to={PAGES.forgotPassword} className="font-semibold text-aqua underline underline-offset-4">Send a new link</Link>}</p>}
                <button type="submit" disabled={loading} className={buttonClass}>{loading ? 'Please wait…' : 'Save new password'}</button>
            </form>
        </Card>
    )
}

export function VerifyEmailPage() {
    const token = useLinkToken()
    const { user, updateUser } = useAuth()
    const [state, setState] = useState<'working' | 'done' | 'failed'>(token ? 'working' : 'failed')
    const [error, setError] = useState(token ? '' : 'This link is incomplete. Open the link from the email again.')
    const started = useRef(false)

    useEffect(() => {
        if (!token || started.current) return
        started.current = true
        apiPost('/api/auth/verify-email', { token })
            .then(() => setState('done'))
            .catch((err) => { setError(failure(err)); setState('failed') })
    }, [token])

    // If this browser is signed in, the banner asking to confirm should go away.
    useEffect(() => {
        const current = sessionStorage.getItem('access_token')
        if (state === 'done' && user && !user.email_verified && current) updateUser({ ...user, email_verified: true }, current)
    }, [state, user, updateUser])

    return (
        <Card title="Confirm your email">
            {state === 'working' && <Notice>Confirming…</Notice>}
            {state === 'done' && <Notice>Your email is confirmed. Thank you!</Notice>}
            {state === 'failed' && <Notice error>{error} {user && 'You can send a new link from the banner in the app.'}</Notice>}
            <p className="mt-6 text-center">
                <Link to={user ? '/dashboard' : PAGES.login} className="font-semibold text-aqua underline underline-offset-4">{user ? 'Go to the dashboard' : 'Sign in'}</Link>
            </p>
        </Card>
    )
}
