import { useState } from 'react'
import { apiAuthenticated, ApiError } from '@/api/client'
import { useAuth } from '@/auth/AuthContext'

/** Shown in the app while the account's email is not confirmed, with a button to send the link again. */
export default function EmailBanner() {
    const { user } = useAuth()
    const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')
    const [message, setMessage] = useState('')
    if (!user || user.email_verified !== false) return null

    async function resend() {
        const token = sessionStorage.getItem('access_token')
        if (!token || status === 'sending') return
        setStatus('sending')
        try {
            await apiAuthenticated('/api/auth/resend-verification', 'POST', {}, token)
            setStatus('sent')
        } catch (error) {
            setMessage(error instanceof ApiError ? error.message : 'Could not send the email. Please try again.')
            setStatus('failed')
        }
    }

    return (
        <div role="status" className="mb-4 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-warn/50 bg-warn/10 px-4 py-3 text-sm">
            <p className="min-w-0 flex-1">
                {status === 'sent' ? <>We sent a new link to <strong>{user.email}</strong>. Check your spam folder too.</>
                    : status === 'failed' ? message
                    : <>Please confirm your email: open the link we sent to <strong>{user.email}</strong>.</>}
            </p>
            {status !== 'sent' && (
                <button type="button" onClick={resend} disabled={status === 'sending'}
                    className="rounded-lg border border-white/30 px-3 py-1.5 font-semibold hover:bg-white/10 disabled:opacity-50">
                    {status === 'sending' ? 'Sending…' : 'Send the link again'}
                </button>
            )}
        </div>
    )
}
