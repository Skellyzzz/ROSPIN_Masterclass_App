import { apiAuthenticated, sessionToken as token } from '@/api/client'

export type Level = 'beginner' | 'intermediate' | 'advanced'
/** null means "no limit" (or, for level, "not chosen"). */
export type Preferences = { level: Level | null; max_height_m: number | null; max_walk_m: number | null }

export function getPreferences(signal?: AbortSignal): Promise<Preferences> {
    return apiAuthenticated<Preferences>('/api/preferences', 'GET', undefined, token(), signal)
}

export function savePreferences(preferences: Preferences): Promise<Preferences> {
    return apiAuthenticated<Preferences>('/api/preferences', 'PUT', preferences, token())
}
