/// <reference types="vite/client" />

// Types for the settings in frontend/.env; add new VITE_ variables here too.
interface ImportMetaEnv {
    readonly VITE_API_URL: string
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}
