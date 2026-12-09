import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { config } from '@/config'

// The parts of Google Identity Services (https://accounts.google.com/gsi/client) used here.
type GoogleIdentity = {
    accounts: {
        id: {
            initialize(options: { client_id: string; callback: (response: { credential: string }) => void }): void
            renderButton(element: HTMLElement, options: Record<string, string | number>): void
        }
    }
}

declare global {
    interface Window { google?: GoogleIdentity }
}

const SCRIPT_URL = 'https://accounts.google.com/gsi/client'
let scriptLoading: Promise<GoogleIdentity> | null = null

function loadGoogle(): Promise<GoogleIdentity> {
    scriptLoading ??= new Promise((resolve, reject) => {
        const script = document.createElement('script')
        script.src = SCRIPT_URL
        script.async = true
        script.onload = () => (window.google ? resolve(window.google) : reject(new Error('Google did not load')))
        script.onerror = () => {
            scriptLoading = null // try again next time
            reject(new Error('Google did not load'))
        }
        document.head.appendChild(script)
    })
    return scriptLoading
}

/** Google's own "Sign in with Google" button; hidden when Google sign-in is not configured. */
export default function GoogleButton({ signup = false, onCredential }: { signup?: boolean; onCredential: (credential: string) => void }) {
    const container = useRef<HTMLDivElement>(null)
    const latest = useRef(onCredential)
    const [failed, setFailed] = useState(false)
    const { t, i18n } = useTranslation()
    const locale = i18n.resolvedLanguage ?? 'en'

    useEffect(() => {
        latest.current = onCredential
    }, [onCredential])

    useEffect(() => {
        if (!config.google) return
        const { clientId } = config.google
        let cancelled = false
        loadGoogle().then((google) => {
            const element = container.current
            if (cancelled || !element) return
            google.accounts.id.initialize({ client_id: clientId, callback: ({ credential }) => latest.current(credential) })
            google.accounts.id.renderButton(element, {
                type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill',
                text: signup ? 'signup_with' : 'signin_with',
                width: Math.min(400, element.offsetWidth || 320),
                locale, // Google's own text in the site's language
            })
        }).catch(() => {
            if (!cancelled) setFailed(true)
        })
        return () => { cancelled = true }
    }, [signup, locale])

    if (!config.google) return null
    return failed
        ? <p role="alert" className="text-center text-sm text-white/75">{t('auth.googleUnavailable')}</p>
        : <div ref={container} className="flex min-h-11 w-full justify-center" />
}
