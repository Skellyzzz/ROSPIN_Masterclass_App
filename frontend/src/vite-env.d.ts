/// <reference types="vite/client" />

// Types for the settings in frontend/.env; add new VITE_ variables here too.
interface ImportMetaEnv {
    readonly VITE_API_URL: string
    readonly VITE_GOOGLE_CLIENT_ID?: string
    readonly VITE_GOOGLE_VERIFY_URL?: string
    readonly VITE_AI_CHAT_ENABLED?: string
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}
