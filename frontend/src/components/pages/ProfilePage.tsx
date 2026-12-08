import { useState, type FormEvent } from 'react'
import { Eye, EyeOff, LogOut, ShieldCheck, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { apiAuthenticated } from '@/api/client'
import { useAuth, type AuthResult, type AuthUser } from '@/auth/AuthContext'
import { getAccessToken, isCurrentSessionToken, saveSession } from '@/auth/session'
import { PAGES } from '@/pages'

type Field = 'firstName' | 'lastName' | 'currentPassword' | 'newPassword' | 'confirmPassword'
type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword'
const inputClass = 'w-full min-w-0 rounded-xl border border-white/20 bg-night px-4 py-3 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua'
const buttonClass = 'min-h-11 rounded-xl bg-sky px-6 py-3 font-semibold text-night hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua disabled:opacity-50'
const cardClass = 'min-w-0 rounded-2xl border border-white/10 bg-panel/90 p-5 shadow-lg sm:p-6'

export default function ProfilePage() {
    const { user, updateUser, logout } = useAuth()
    const { t } = useTranslation()
    const navigate = useNavigate()
    const [values, setValues] = useState<Record<Field, string>>({ firstName: user?.first_name ?? '', lastName: user?.last_name ?? '', currentPassword: '', newPassword: '', confirmPassword: '' })
    const [errors, setErrors] = useState<Partial<Record<Field, string>>>({})
    const [visible, setVisible] = useState<Record<PasswordField, boolean>>({ currentPassword: false, newPassword: false, confirmPassword: false })
    const [profileMessage, setProfileMessage] = useState('')
    const [passwordMessage, setPasswordMessage] = useState('')
    const [profileSuccess, setProfileSuccess] = useState(false)
    const [passwordSuccess, setPasswordSuccess] = useState(false)
    const [profileLoading, setProfileLoading] = useState(false)
    const [passwordLoading, setPasswordLoading] = useState(false)
    const [logoutError, setLogoutError] = useState('')
    const [logoutLoading, setLogoutLoading] = useState(false)

    async function signOut() {
        if (logoutLoading) return
        setLogoutLoading(true)
        setLogoutError('')
        try { await logout(); navigate(PAGES.login, { replace: true }) }
        catch { setLogoutError('Unable to log out. Please try again.') }
        finally { setLogoutLoading(false) }
    }

    function update(field: Field, value: string) {
        setValues((current) => ({ ...current, [field]: value }))
        setErrors((current) => ({ ...current, [field]: undefined }))
    }

    async function saveProfile(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (profileLoading) return
        setProfileSuccess(false)
        setProfileMessage('')
        const next: Partial<Record<Field, string>> = {}
        for (const field of ['firstName', 'lastName'] as const) {
            if (!values[field].trim()) next[field] = t('profile.nameRequired')
            else if (values[field].length > 100) next[field] = t('profile.nameLength')
        }
        setErrors((current) => ({ ...current, firstName: next.firstName, lastName: next.lastName }))
        if (Object.keys(next).length) return
        const token = getAccessToken()
        if (!token) { setProfileMessage(t('profile.expired')); return }
        setProfileLoading(true)
        try {
            const updated = await apiAuthenticated<AuthUser>('/api/auth/me', 'PATCH', { first_name: values.firstName.trim(), last_name: values.lastName.trim() }, token)
            updateUser(updated, token)
            setValues((current) => ({ ...current, firstName: updated.first_name, lastName: updated.last_name }))
            setProfileSuccess(true)
            setProfileMessage(t('profile.updated'))
        } catch {
            setProfileMessage(t('profile.failed'))
        } finally { setProfileLoading(false) }
    }

    async function changePassword(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        if (passwordLoading) return
        setPasswordSuccess(false)
        setPasswordMessage('')
        const next: Partial<Record<Field, string>> = {}
        if (!values.currentPassword) next.currentPassword = t('profile.currentRequired')
        else if (values.currentPassword.length > 1024) next.currentPassword = t('profile.currentLength')
        if (values.newPassword.length < 8 || values.newPassword.length > 1024) next.newPassword = t('profile.passwordLength')
        if (!values.confirmPassword) next.confirmPassword = t('profile.confirmRequired')
        else if (values.confirmPassword !== values.newPassword) next.confirmPassword = t('profile.mismatch')
        setErrors((current) => ({ ...current, currentPassword: next.currentPassword, newPassword: next.newPassword, confirmPassword: next.confirmPassword }))
        if (Object.keys(next).length) return
        const token = getAccessToken()
        if (!token) { setPasswordMessage(t('profile.expired')); return }
        setPasswordLoading(true)
        try {
            const result = await apiAuthenticated<AuthResult>('/api/auth/change-password', 'POST', { current_password: values.currentPassword, new_password: values.newPassword }, token)
            if (!isCurrentSessionToken(token)) return
            saveSession(result, true)
            setValues((current) => ({ ...current, currentPassword: '', newPassword: '', confirmPassword: '' }))
            setPasswordSuccess(true)
            setPasswordMessage(t('profile.passwordChanged'))
        } catch {
            setPasswordMessage(t('profile.failed'))
        } finally { setPasswordLoading(false) }
    }

    function field(id: Field, label: string, autoComplete: string, password?: PasswordField) {
        const error = errors[id]
        const toggleLabels = { currentPassword: ['profile.showCurrent', 'profile.hideCurrent'], newPassword: ['profile.showNew', 'profile.hideNew'], confirmPassword: ['profile.showConfirm', 'profile.hideConfirm'] }
        return <div>
            <label htmlFor={id} className="mb-2 block font-semibold">{label}</label>
            <div className="relative">
                <input id={id} name={id} type={password && !visible[password] ? 'password' : 'text'} autoComplete={autoComplete} required
                    maxLength={password ? 1024 : 100} minLength={id === 'newPassword' ? 8 : 1}
                    value={values[id]} onChange={(event) => update(id, event.target.value)} aria-invalid={!!error} aria-describedby={error ? `${id}-error` : undefined}
                    className={`${inputClass} ${password ? 'pr-14' : ''} ${error ? 'border-danger' : ''}`} />
                {password && <button type="button" onClick={() => setVisible((current) => ({ ...current, [password]: !current[password] }))}
                    aria-label={t(toggleLabels[password][visible[password] ? 1 : 0])} aria-pressed={visible[password]}
                    className="absolute inset-y-0 right-0 flex min-w-11 items-center justify-center text-white/70 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua">
                    {visible[password] ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
                </button>}
            </div>
            {error && <p id={`${id}-error`} className="mt-1 text-sm text-danger">{error}</p>}
        </div>
    }

    return <section className="mx-auto max-w-6xl space-y-6">
        <h1 className="font-display text-3xl font-bold sm:text-4xl">{t('profile.title')}</h1>
        <header className="relative overflow-hidden rounded-2xl border border-aqua/20 bg-panel p-5 shadow-lg sm:p-8">
            <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-20 h-52 w-52 rounded-full bg-aqua/10 blur-3xl" />
            <div className="relative flex min-w-0 flex-wrap items-center gap-5">
                <div aria-hidden="true" className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-sky text-2xl font-bold text-night shadow-lg">{user?.first_name[0]?.toUpperCase()}{user?.last_name[0]?.toUpperCase()}</div>
                <div className="min-w-0 break-words"><p className="font-display text-2xl font-bold">{user?.first_name} {user?.last_name}</p><p className="mt-1 break-all text-white/80">{user?.email}</p>{user?.created_at && <p className="mt-2 text-sm text-white/70">{t('profile.created', { date: user.created_at })}</p>}</div>
            </div>
        </header>
        <div className="grid min-w-0 gap-6 lg:grid-cols-2 lg:items-start">
            <form noValidate onSubmit={saveProfile} aria-labelledby="personal-details-heading" className={`${cardClass} space-y-5`}>
                <div className="flex items-center gap-3 border-b border-white/10 pb-4">
                    <span className="rounded-xl bg-aqua/10 p-3 text-aqua"><UserRound size={20} aria-hidden="true" /></span>
                    <h2 id="personal-details-heading" className="font-display text-xl font-bold">{t('profile.personalDetails')}</h2>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                    {field('firstName', t('profile.firstName'), 'given-name')}
                    {field('lastName', t('profile.lastName'), 'family-name')}
                </div>
                <div><label htmlFor="profile-email" className="mb-2 block font-semibold">{t('profile.email')}</label><input id="profile-email" type="email" className={`${inputClass} text-white/80`} value={user?.email ?? ''} readOnly /></div>
                {profileMessage && <p role={profileSuccess ? 'status' : 'alert'}>{profileMessage}</p>}
                <button className={`${buttonClass} w-full sm:w-auto`} disabled={profileLoading} type="submit">{t(profileLoading ? 'profile.saving' : 'profile.save')}</button>
            </form>
            <div className="min-w-0 space-y-6">
                <form noValidate onSubmit={changePassword} aria-labelledby="security-heading" className={`${cardClass} space-y-5`}>
                    <div className="flex items-center gap-3 border-b border-white/10 pb-4">
                        <span className="rounded-xl bg-aqua/10 p-3 text-aqua"><ShieldCheck size={20} aria-hidden="true" /></span>
                        <h2 id="security-heading" className="font-display text-xl font-bold">{t('profile.changePassword')}</h2>
                    </div>
                    {field('currentPassword', t('profile.currentPassword'), 'current-password', 'currentPassword')}
                    {field('newPassword', t('profile.newPassword'), 'new-password', 'newPassword')}
                    {field('confirmPassword', t('profile.confirmPassword'), 'new-password', 'confirmPassword')}
                    {passwordMessage && <p role={passwordSuccess ? 'status' : 'alert'}>{passwordMessage}</p>}
                    <button className={`${buttonClass} w-full sm:w-auto`} disabled={passwordLoading} type="submit">{t(passwordLoading ? 'profile.saving' : 'profile.changePassword')}</button>
                </form>
                <section aria-labelledby="logout-heading" className={`${cardClass} flex flex-wrap items-center justify-between gap-4`}>
                    <h2 id="logout-heading" className="font-display text-xl font-bold">{t('profile.logout')}</h2>
                    {logoutError && <p role="alert">{logoutError}</p>}
                    <button type="button" disabled={logoutLoading} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/30 px-5 py-3 font-semibold text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-aqua sm:w-auto" onClick={signOut}><LogOut size={18} aria-hidden="true" />{t('profile.logout')}</button>
                </section>
            </div>
        </div>
    </section>
}