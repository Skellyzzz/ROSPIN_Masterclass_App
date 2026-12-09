import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/config', () => ({
    config: {
        apiUrl: 'http://api.test',
        google: { clientId: 'client.apps.googleusercontent.com', verifyUrl: 'http://verify.test' },
    },
}))

const { signInWithGoogle } = await import('../src/api/google')

function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

describe('signInWithGoogle', () => {
    afterEach(() => vi.unstubAllGlobals())

    it('sends the Google token to the verifier, then the assertion to the API', async () => {
        const result = { user: { id: 1, first_name: 'Ana', last_name: 'Pop', email: 'ana@gmail.com' }, token: 't', token_type: 'bearer' }
        const fetch = vi.fn()
            .mockResolvedValueOnce(json({ assertion: 'signed-assertion' }))
            .mockResolvedValueOnce(json(result))
        vi.stubGlobal('fetch', fetch)

        await expect(signInWithGoogle('google-id-token')).resolves.toEqual(result)
        expect(fetch.mock.calls[0][0]).toBe('http://verify.test')
        expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ credential: 'google-id-token' })
        expect(fetch.mock.calls[1][0]).toBe('http://api.test/api/auth/google')
        expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ assertion: 'signed-assertion' })
    })

    it('stops when the verifier refuses the token', async () => {
        const fetch = vi.fn().mockResolvedValueOnce(json({ detail: 'Invalid Google sign-in' }, 401))
        vi.stubGlobal('fetch', fetch)

        await expect(signInWithGoogle('bad')).rejects.toThrow('Google sign-in failed')
        expect(fetch).toHaveBeenCalledTimes(1) // the API is never asked
    })
})
