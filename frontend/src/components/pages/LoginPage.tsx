import { useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import PublicNavbar from '@/components/layout/PublicNavbar'
import { apiPost, ApiError } from '@/api/client'
import { signInWithGoogle } from '@/api/google'
import { useAuth, type AuthResult } from '@/auth/AuthContext'
import GoogleButton from '@/components/auth/GoogleButton'
import { config } from '@/config'
import { PAGES } from '@/pages'

type Field = 'firstName' | 'lastName' | 'email' | 'password' | 'confirmPassword'

export function AuthPage({ signup = false }: { signup?: boolean }) {
    const { login } = useAuth()
    const { t } = useTranslation()
    const location = useLocation()
    const navigate = useNavigate()
    const [values, setValues] = useState<Record<Field, string>>({ firstName: '', lastName: '', email: '', password: '', confirmPassword: '' })
    const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
    const [visible, setVisible] = useState(false)
    const [confirmVisible, setConfirmVisible] = useState(false)
    const [message, setMessage] = useState('')
    const [success, setSuccess] = useState(false)
    const [loading, setLoading] = useState(false)

    function update(field: Field, value: string) {
        setValues((current) => ({ ...current, [field]: value }))
        setErrors((current) => ({ ...current, [field]: undefined }))
        setMessage('')
        setSuccess(false)
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (loading) return
        setMessage('')
        setSuccess(false)
        const next: Partial<Record<Field, string>> = {}
        if (signup && !values.firstName.trim()) next.firstName = t('auth.firstNameRequired')
        if (signup && !values.lastName.trim()) next.lastName = t('auth.lastNameRequired')
        if (!values.email.trim()) next.email = t('auth.emailRequired')
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) next.email = t('auth.emailInvalid')
        if (!values.password) next.password = t('auth.passwordRequired')
        else if (signup && values.password.length < 8) next.password = t('auth.passwordShort')
        if (signup && !values.confirmPassword) next.confirmPassword = t('auth.confirmRequired')
        else if (signup && values.confirmPassword !== values.password) next.confirmPassword = t('auth.mismatch')
        setErrors(next)
        if (Object.keys(next).length) return

        setLoading(true)
        try {
            const data = signup
                ? { first_name: values.firstName.trim(), last_name: values.lastName.trim(), email: values.email.trim(), password: values.password }
                : { email: values.email.trim(), password: values.password }
            finish(await apiPost<AuthResult>(signup ? '/api/auth/register' : '/api/auth/login', data))
        } catch (error) {
            setMessage(error instanceof ApiError ? error.message : t('auth.failed'))
        } finally {
            setLoading(false)
        }
    }

    // After any successful sign-in: keep the token, then go back to the page that asked for it.
    function finish(result: AuthResult) {
        login(result)
        const from = location.state?.from
        const path: string = typeof from === 'string' ? from : typeof from?.pathname === 'string'
            ? from.pathname + (typeof from.search === 'string' ? from.search : '') + (typeof from.hash === 'string' ? from.hash : '')
            : ''
        const safe = path.startsWith('/') && !path.startsWith('//') && !path.includes('\\')
            && !Array.from(path).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
        navigate(safe ? path : '/dashboard', { replace: true })
    }

    async function google(credential: string) {
        if (loading) return
        setMessage('')
        setLoading(true)
        try {
            finish(await signInWithGoogle(credential))
        } catch (error) {
            setMessage(error instanceof ApiError ? error.message : t('auth.googleFailed'))
        } finally {
            setLoading(false)
        }
    }

    const inputClass = 'w-full rounded-xl border border-white/20 bg-night px-4 py-3 text-white placeholder:text-white/40 focus:border-aqua'

    function field(id: Field, label: string, type: string, autoComplete: string, show?: boolean, toggle?: () => void) {
        const error = errors[id]
        return (
            <div>
                <label htmlFor={id} className="mb-2 block font-semibold">{label}</label>
                <div className="relative">
                    <input
                        id={id} name={id} type={show ? 'text' : type} autoComplete={autoComplete}
                        value={values[id]} onChange={(event) => update(id, event.target.value)}
                        aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
                        required className={`${inputClass} ${toggle ? 'pr-14' : ''} ${error ? 'border-danger' : ''}`}
                    />
                    {toggle && (
                        <button type="button" onClick={toggle} aria-label={t(show ? 'auth.hide' : 'auth.show', { field: label.toLowerCase() })}
                            aria-pressed={show} className="absolute inset-y-0 right-0 flex items-center px-4 text-white/70 hover:text-white">
                            {show ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                        </button>
                    )}
                </div>
                {error && <p id={`${id}-error`} className="mt-1 text-sm text-danger">{error}</p>}
            </div>
        )
    }

    return (
        <>
            <PublicNavbar />
            <main className="hero-sea px-4 py-12 sm:px-6 sm:py-20">
                <div className="mx-auto w-full max-w-md rounded-2xl border border-white/10 bg-panel/90 p-6 shadow-2xl shadow-black/40 sm:p-8">
                    <h1 className="font-display text-3xl font-bold">{t(signup ? 'auth.signUpTitle' : 'auth.signInTitle')}</h1>
                    <p className="mt-3 text-white/75">{t(signup ? 'auth.signUpSubtitle' : 'auth.signInSubtitle')}</p>
                    {config.google && <>
                        <div className="mt-8"><GoogleButton signup={signup} onCredential={google} /></div>
                        <div className="mt-6 flex items-center gap-3 text-sm text-white/60" aria-hidden="true">
                            <span className="h-px flex-1 bg-white/15" />{t('auth.or')}<span className="h-px flex-1 bg-white/15" />
                        </div>
                    </>}
                    <form className={`${config.google ? 'mt-6' : 'mt-8'} space-y-5`} noValidate onSubmit={submit}>
                        {signup && field('firstName', t('auth.firstName'), 'text', 'given-name')}
                        {signup && field('lastName', t('auth.lastName'), 'text', 'family-name')}
                        {field('email', t('auth.email'), 'email', 'email')}
                        {field('password', t('auth.password'), 'password', signup ? 'new-password' : 'current-password', visible, () => setVisible((v) => !v))}
                        {signup && <p className="-mt-3 text-sm text-white/65">{t('auth.passwordHint')}</p>}
                        {!signup && <p className="-mt-3 text-right text-sm"><Link to={PAGES.forgotPassword} className="text-aqua underline underline-offset-4">{t('auth.forgot')}</Link></p>}
                        {signup && field('confirmPassword', t('auth.confirmPassword'), 'password', 'new-password', confirmVisible, () => setConfirmVisible((v) => !v))}
                        {message && <p role={success ? 'status' : 'alert'} className="rounded-xl border border-warn/50 bg-warn/10 p-4 text-sm">{message}</p>}
                        <button type="submit" disabled={loading} className="w-full rounded-xl bg-sky px-6 py-3 font-semibold text-night hover:brightness-110 disabled:opacity-50">
                            {t(loading ? 'auth.wait' : signup ? 'auth.createAccount' : 'auth.signIn')}
                        </button>
                    </form>
                    <p className="mt-6 text-center text-white/75">
                        {t(signup ? 'auth.haveAccount' : 'auth.noAccount')}
                        <Link to={signup ? PAGES.login : PAGES.signup} state={location.state} className="font-semibold text-aqua underline underline-offset-4">
                            {t(signup ? 'auth.signIn' : 'auth.signUp')}
                        </Link>
                    </p>
                </div>
            </main>
        </>
    )
}

export default function LoginPage() {
    return <AuthPage />
}
