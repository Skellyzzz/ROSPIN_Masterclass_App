import { apiAuthenticated, sessionToken } from '@/api/client'
import type { SpotChatMessage, SpotLayerChatResponse, SpotLayerId } from '@/api/types'

export function chatAboutSpot(
    id: number,
    request: { language: 'en' | 'ro'; layer_id: SpotLayerId; message: string; history: SpotChatMessage[] },
): Promise<SpotLayerChatResponse> {
    return apiAuthenticated<SpotLayerChatResponse>(
        `/api/spots/${id}/explain`,
        'POST',
        request,
        sessionToken(),
    )
}
