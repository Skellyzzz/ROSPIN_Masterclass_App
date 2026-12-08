// Settings from frontend/.env (copy .env.example). Read them from here, never from import.meta.env elsewhere,
// so a missing value fails in one place with a clear message.

function required(name: keyof ImportMetaEnv): string {
    const value = import.meta.env[name]
    if (!value) {
        throw new Error(`${name} is not set: copy frontend/.env.example to frontend/.env and fill it in`)
    }
    return value
}

export const config = {
    apiUrl: required('VITE_API_URL').replace(/\/+$/, ''),
    googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID || '',
}
