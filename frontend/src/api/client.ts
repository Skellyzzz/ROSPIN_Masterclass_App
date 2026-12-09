import { config } from '@/config'

/** A failed API call. status is null when the API could not be reached at all. */
export class ApiError extends Error {
    readonly status: number | null

    constructor(message: string, status: number | null) {
        super(message)
        this.name = 'ApiError'
        this.status = status
    }
}

// Shown to users: no addresses or other technical detail.
const UNREACHABLE = 'Could not reach the server. Check your connection and try again.'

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
        throw new ApiError(UNREACHABLE, null)
    }

    if (!response.ok) {
        // FastAPI puts the reason in "detail": a string, or a list for validation errors.
        const body = await response.json().catch(() => null)
        const detail = typeof body?.detail === 'string' ? body.detail : response.statusText
        throw new ApiError(detail || `HTTP ${response.status}`, response.status)
    }
    return (await response.json()) as T
}

export async function apiPost<T>(path: string, data: unknown): Promise<T> {
    let response: Response
    try {
        response = await fetch(config.apiUrl + path, {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
        })
    } catch {
        throw new ApiError(UNREACHABLE, null)
    }

    if (!response.ok) {
        const body = await response.json().catch(() => null)
        const detail = typeof body?.detail === 'string' ? body.detail : 'Please check your information and try again.'
        throw new ApiError(detail, response.status)
    }
    if (response.status === 204) return undefined as T
    return (await response.json()) as T
}

/** A request with the login token. data undefined = no body (GET, DELETE). */
export async function apiAuthenticated<T>(path: string, method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', data: unknown, token: string, signal?: AbortSignal): Promise<T> {
    let response: Response
    try {
        response = await fetch(config.apiUrl + path, {
            method,
            signal,
            headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: data === undefined ? undefined : JSON.stringify(data),
        })
    } catch (err) {
        if (signal?.aborted) throw err
        throw new ApiError(UNREACHABLE, null)
    }
    if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new ApiError(typeof body?.detail === 'string' ? body.detail : 'Please check your information and try again.', response.status)
    }
    if (response.status === 204) return undefined as T
    return await response.json() as T
}

/** The signed-in user's login token; ApiError 401 if there is none. */
export function sessionToken(): string {
    const value = sessionStorage.getItem('access_token')
    if (!value) throw new ApiError('Your session has expired. Please sign in again.', 401)
    return value
}
