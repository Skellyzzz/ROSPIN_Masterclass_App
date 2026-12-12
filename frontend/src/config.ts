// Settings from frontend/.env (copy .env.example). Read them from here, never from import.meta.env elsewhere,
// so a missing value fails in one place with a clear message.

function required(name: keyof ImportMetaEnv): string {
    const value = import.meta.env[name]
    if (!value) {
        throw new Error(`${name} is not set: copy frontend/.env.example to frontend/.env and fill it in`)
    }
    return value
}

function optional(name: keyof ImportMetaEnv): string | undefined {
    return import.meta.env[name] || undefined
}

const googleClientId = optional('VITE_GOOGLE_CLIENT_ID')
const googleVerifyUrl = optional('VITE_GOOGLE_VERIFY_URL')

// The AI spot assistant needs a model on the backend; it stays hidden unless this is exactly "true".
const aiChatEnabled = optional('VITE_AI_CHAT_ENABLED') === 'true'

export const config = {
    apiUrl: required('VITE_API_URL').replace(/\/+$/, ''),
    // Google sign-in shows only when both are set (see .env.example).
    google: googleClientId && googleVerifyUrl ? { clientId: googleClientId, verifyUrl: googleVerifyUrl } : null,
    aiChatEnabled,
}
