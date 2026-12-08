import { useState, type FormEvent } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { apiAuthenticated } from '@/api/client'
import { useAuth, type AuthUser } from '@/auth/AuthContext'
import { PAGES } from '@/pages'

type Field = 'firstName' | 'lastName' | 'currentPassword' | 'newPassword' | 'confirmPassword'
type PasswordField = 'currentPassword' | 'newPassword' | 'confirmPassword'
const inputClass = 'w-full rounded-xl border border-white/20 bg-night px-4 py-3 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua'
const buttonClass = 'min-h-11 rounded-xl bg-sky px-6 py-3 font-semibold text-night hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua disabled:opacity-50'
const cardClass = 'space-y-5 rounded-2xl border border-white/10 bg-panel/90 p-4 sm:p-6'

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
        const token = sessionStorage.getItem('access_token')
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
        const token = sessionStorage.getItem('access_token')
        if (!token) { setPasswordMessage(t('profile.expired')); return }
        setPasswordLoading(true)
        try {
            await apiAuthenticated('/api/auth/change-password', 'POST', { current_password: values.currentPassword, new_password: values.newPassword }, token)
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

    return <section className="mx-auto max-w-2xl space-y-6">
        <h1 className="font-display text-3xl font-bold">{t('profile.title')}</h1>
        <header className={`${cardClass} flex flex-wrap items-center gap-4 break-words`}>
            <div aria-hidden="true" className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-sky font-bold text-night">{user?.first_name[0]?.toUpperCase()}{user?.last_name[0]?.toUpperCase()}</div>
            <div className="min-w-0"><p className="font-bold">{user?.first_name} {user?.last_name}</p><p>{user?.email}</p>{user?.created_at && <p>{t('profile.created', { date: user.created_at })}</p>}</div>
        </header>
        <form noValidate onSubmit={saveProfile} className={cardClass}>
            <h2 className="font-display text-xl font-bold">{t('profile.personalDetails')}</h2>
            {field('firstName', t('profile.firstName'), 'given-name')}
            {field('lastName', t('profile.lastName'), 'family-name')}
            <div><label htmlFor="profile-email" className="mb-2 block font-semibold">{t('profile.email')}</label><input id="profile-email" type="email" className={inputClass} value={user?.email ?? ''} readOnly /></div>
            {profileMessage && <p role={profileSuccess ? 'status' : 'alert'}>{profileMessage}</p>}
            <button className={buttonClass} disabled={profileLoading} type="submit">{t(profileLoading ? 'profile.saving' : 'profile.save')}</button>
        </form>
        <form noValidate onSubmit={changePassword} className={cardClass}>
            <h2 className="font-display text-xl font-bold">{t('profile.changePassword')}</h2>
            {field('currentPassword', t('profile.currentPassword'), 'current-password', 'currentPassword')}
            {field('newPassword', t('profile.newPassword'), 'new-password', 'newPassword')}
            {field('confirmPassword', t('profile.confirmPassword'), 'new-password', 'confirmPassword')}
            {passwordMessage && <p role={passwordSuccess ? 'status' : 'alert'}>{passwordMessage}</p>}
            <button className={buttonClass} disabled={passwordLoading} type="submit">{t(passwordLoading ? 'profile.saving' : 'profile.changePassword')}</button>
        </form>
        <button type="button" className={buttonClass} onClick={() => { logout(); navigate(PAGES.login, { replace: true }) }}>{t('profile.logout')}</button>
    </section>
}