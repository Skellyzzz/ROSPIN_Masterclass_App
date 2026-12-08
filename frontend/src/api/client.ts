import { config } from '@/config'
import { fetchWithSession, RefreshError } from '@/auth/session'

/** A failed API call. status is null when the API could not be reached at all. */
export class ApiError extends Error {
    readonly status: number | null

    constructor(message: string, status: number | null) {
        super(message)
        this.name = 'ApiError'
        this.status = status
    }
}

type QueryValue = string | number | undefined

/** GET a JSON response from the backend. Undefined query values are left out. */
export async function apiGet<T>(
    path: string,
    query: Record<string, QueryValue> = {},
    signal?: AbortSignal,
): Promise<T> {
    const url = new URL(config.apiUrl + path)
    for (const [key, value] of Object.entries(query)) {
        if (value !== undefined) url.searchParams.set(key, String(value))
    }

    let response: Response
    try {
        response = await fetch(url, { signal, headers: { Accept: 'application/json' } })
    } catch (err) {
        if (signal?.aborted) throw err // the caller cancelled: not an API problem
        throw new ApiError(`Could not reach the API at ${config.apiUrl}`, null)
    }

    if (!response.ok) {
        // FastAPI puts the reason in "detail": a string, or a list for validation errors.
        const body = await response.json().catch(() => null)
        const detail = typeof body?.detail === 'string' ? body.detail : response.statusText
        throw new ApiError(detail || `HTTP ${response.status}`, response.status)
    }
    if (response.status === 204) return undefined as T
    return (await response.json()) as T
}

export async function apiPost<T>(path: string, data: unknown): Promise<T> {
    let response: Response
    try {
        response = await fetch(config.apiUrl + path, {
            method: 'POST',
            credentials: 'include',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        })
    } catch {
        throw new ApiError(`Could not reach the API at ${config.apiUrl}`, null)
    }

    if (!response.ok) {
        const body = await response.json().catch(() => null)
        const detail = typeof body?.detail === 'string' ? body.detail : 'Please check your information and try again.'
        throw new ApiError(detail, response.status)
    }
    if (response.status === 204) return undefined as T
    return (await response.json()) as T
}

export async function apiAuthenticated<T>(path: string, method: 'POST' | 'PATCH', data: unknown, token: string): Promise<T> {
    let response: Response
    try {
        response = await fetchWithSession(path, {
            method,
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        }, token)
    } catch (error) {
        if (error instanceof RefreshError) throw new ApiError(error.message, error.status)
        throw new ApiError(`Could not reach the API at ${config.apiUrl}`, null)
    }
    if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new ApiError(typeof body?.detail === 'string' ? body.detail : 'Please check your information and try again.', response.status)
    }
    if (response.status === 204) return undefined as T
    return await response.json() as T
}
