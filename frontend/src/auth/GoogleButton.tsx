import { useEffect, useRef, useState } from 'react'
import { config } from '@/config'

type GoogleIdentity = { accounts: { id: { initialize: (options: { client_id: string; callback: (response: { credential: string }) => void }) => void; renderButton: (element: HTMLElement, options: object) => void } } }
declare global { interface Window { google?: GoogleIdentity } }

export default function GoogleButton({ onCredential }: { onCredential: (credential: string) => void }) {
    const element = useRef<HTMLDivElement>(null)
    const callback = useRef(onCredential)
    callback.current = onCredential
    const [error, setError] = useState(false)
    useEffect(() => {
        if (!config.googleClientId) return
        let active = true
        function render() {
            if (!active || !element.current || !window.google) return
            window.google.accounts.id.initialize({ client_id: config.googleClientId, callback: (response) => callback.current(response.credential) })
            window.google.accounts.id.renderButton(element.current, { theme: 'outline', size: 'large' })
        }
        if (window.google) { render(); return () => { active = false } }
        const script = document.createElement('script')
        script.src = 'https://accounts.google.com/gsi/client'
        script.async = true
        script.onload = render
        script.onerror = () => { if (active) setError(true) }
        document.head.appendChild(script)
        return () => { active = false; script.remove() }
    }, [])
    if (!config.googleClientId) return null
    return <div className="mt-5"><div ref={element} />{error && <p role="alert">Google sign-in is unavailable. Please try again later.</p>}</div>
}