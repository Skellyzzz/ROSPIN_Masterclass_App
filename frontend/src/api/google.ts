import { apiPost, ApiError } from '@/api/client'
import type { AuthResult } from '@/auth/AuthContext'
import { config } from '@/config'

/**
 * Sign in with the ID token from Google's button. Two steps, because the API cannot reach Google from its
 * private network: the verifier function checks the token with Google and returns a short-lived assertion,
 * which the API exchanges for our usual login token (backend/google_verify/__init__.py explains the setup).
 */
export async function signInWithGoogle(credential: string): Promise<AuthResult> {
    if (!config.google) throw new ApiError('Google sign-in is not set up.', null)
    let response: Response
    try {
        response = await fetch(config.google.verifyUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credential }),
        })
    } catch {
        throw new ApiError('Could not reach Google sign-in. Please try again.', null)
    }
    if (!response.ok) throw new ApiError('Google sign-in failed. Please try again.', response.status)
    const { assertion } = await response.json() as { assertion: string }
    return apiPost<AuthResult>('/api/auth/google', { assertion })
}
