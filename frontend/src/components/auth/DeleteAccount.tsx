import { useState, type FormEvent } from 'react'
import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { apiAuthenticated, ApiError } from '@/api/client'
import { useAuth } from '@/auth/AuthContext'
import { PAGES } from '@/pages'

/** Deletes the account for good (DELETE /api/auth/me). Accounts with a password must type it; accounts made
 * with Google sign-in have none, so they only confirm. */
export default function DeleteAccount({ className = '' }: { className?: string }) {
    const { t } = useTranslation()
    const { user, logout } = useAuth()
    const navigate = useNavigate()
    const [open, setOpen] = useState(false)
    const [password, setPassword] = useState('')
    const [error, setError] = useState('')
    const [loading, setLoading] = useState(false)
    const needsPassword = user?.has_password !== false

    function close() {
        setOpen(false)
        setPassword('')
        setError('')
    }

    async function remove(event: FormEvent) {
        event.preventDefault()
        if (loading) return
        if (needsPassword && !password) return setError(t('profile.currentRequired'))
        const token = sessionStorage.getItem('access_token')
        if (!token) return setError(t('profile.expired'))
        setLoading(true)
        setError('')
        try {
            await apiAuthenticated('/api/auth/me', 'DELETE', needsPassword ? { password } : {}, token)
            logout()
            navigate(PAGES.login, { replace: true }) // like the Logout button
        } catch (err) {
            setError(err instanceof ApiError && err.status === 400 ? t('profile.deleteWrongPassword') : t('profile.failed'))
            setLoading(false)
        }
    }

    return (
        <section aria-labelledby="delete-heading" className={`${className} border-danger/40`}>
            <h2 id="delete-heading" className="font-display text-xl font-bold">{t('profile.deleteTitle')}</h2>
            <p className="mt-2 text-sm text-white/80">{t('profile.deleteWarning')}</p>
            {!open ? (
                <button type="button" onClick={() => setOpen(true)}
                    className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-danger/60 px-5 py-3 font-semibold text-danger hover:bg-danger/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua sm:w-auto">
                    <Trash2 size={18} aria-hidden="true" />{t('profile.deleteButton')}
                </button>
            ) : (
                <form noValidate onSubmit={remove} className="mt-4 space-y-4">
                    {needsPassword ? (
                        <div>
                            <label htmlFor="delete-password" className="mb-2 block font-semibold">{t('profile.deletePassword')}</label>
                            <input id="delete-password" type="password" autoComplete="current-password" value={password} autoFocus
                                onChange={(event) => { setPassword(event.target.value); setError('') }}
                                className="w-full min-w-0 rounded-xl border border-white/20 bg-night px-4 py-3 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua" />
                        </div>
                    ) : <p className="font-semibold">{t('profile.deleteConfirm')}</p>}
                    {error && <p role="alert" className="text-sm text-danger">{error}</p>}
                    <div className="flex flex-wrap gap-3">
                        <button type="submit" disabled={loading}
                            className="min-h-11 rounded-xl bg-danger px-5 py-3 font-semibold text-white hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua disabled:opacity-50">
                            {t(loading ? 'profile.saving' : 'profile.deleteForever')}
                        </button>
                        <button type="button" onClick={close} disabled={loading}
                            className="min-h-11 rounded-xl border border-white/30 px-5 py-3 font-semibold hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua">
                            {t('profile.cancel')}
                        </button>
                    </div>
                </form>
            )}
        </section>
    )
}
