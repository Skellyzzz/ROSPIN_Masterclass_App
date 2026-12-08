import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiPost, ApiError } from '@/api/client'
import PublicNavbar from '@/components/layout/PublicNavbar'

export default function AccountActionPage({ action }: { action: 'forgot' | 'reset' | 'verify' }) {
    const [params] = useSearchParams()
    const token = params.get('token') || ''
    const [value, setValue] = useState('')
    const [confirm, setConfirm] = useState('')
    const [message, setMessage] = useState('')
    const [done, setDone] = useState(false)
    const [loading, setLoading] = useState(false)
    const title = action === 'forgot' ? 'Forgot password' : action === 'reset' ? 'Reset password' : 'Verify email'

    async function submit(event: FormEvent) {
        event.preventDefault()
        if (loading) return
        setMessage('')
        if (action !== 'forgot' && !token) { setMessage('The link is missing a token.'); return }
        if (action === 'reset' && (value.length < 8 || value !== confirm)) {
            setMessage(value.length < 8 ? 'Use at least 8 characters.' : 'Passwords do not match.')
            return
        }
        setLoading(true)
        try {
            await apiPost(action === 'forgot' ? '/api/auth/forgot-password' : action === 'reset' ? '/api/auth/reset-password' : '/api/auth/verify-email',
                action === 'forgot' ? { email: value.trim() } : action === 'reset' ? { token, new_password: value } : { token })
            setDone(true)
            setMessage(action === 'forgot' ? 'If an account exists for that email, reset instructions will be sent.' : action === 'reset' ? 'Your password has been reset.' : 'Your email has been verified.')
        } catch (error) {
            setMessage(error instanceof ApiError ? error.message : 'Something went wrong. Please try again.')
        } finally { setLoading(false) }
    }

    const inputClass = 'w-full rounded-xl border border-white/20 bg-night px-4 py-3 text-white focus:border-aqua'
    return <><PublicNavbar /><main className="hero-sea px-4 py-12"><div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-panel/90 p-6">
        <h1 className="font-display text-3xl font-bold">{title}</h1>
        <form className="mt-8 space-y-5" onSubmit={submit}>
            {action === 'forgot' && <div><label htmlFor="action-email">Email</label><input id="action-email" type="email" autoComplete="email" required value={value} onChange={(event) => setValue(event.target.value)} className={inputClass} /></div>}
            {action === 'reset' && <><div><label htmlFor="action-password">New password</label><input id="action-password" type="password" autoComplete="new-password" required value={value} onChange={(event) => setValue(event.target.value)} className={inputClass} /></div><div><label htmlFor="action-confirm">Confirm password</label><input id="action-confirm" type="password" autoComplete="new-password" required value={confirm} onChange={(event) => setConfirm(event.target.value)} className={inputClass} /></div></>}
            {message && <p role={done ? 'status' : 'alert'}>{message}</p>}
            {!done && <button className="w-full rounded-xl bg-sky px-6 py-3 font-semibold text-night disabled:opacity-50" disabled={loading} type="submit">{loading ? 'Please wait…' : action === 'forgot' ? 'Send reset link' : title}</button>}
        </form>
        <Link to="/login" className="mt-6 inline-block text-aqua underline">Back to sign in</Link>
    </div></main></>
}