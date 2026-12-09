// Translations: import this file once (main.tsx), then use `const { t } = useTranslation()` in components.
// The language the visitor picks (LanguageSwitch) is kept in localStorage; English is the default.
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import en from './locales/en'
import ro from './locales/ro'

export const LANGUAGES = ['en', 'ro'] as const
export type Language = (typeof LANGUAGES)[number]
const STORAGE_KEY = 'language'

function isLanguage(value: unknown): value is Language {
    return LANGUAGES.includes(value as Language)
}

function savedLanguage(): Language {
    try {
        const value = localStorage.getItem(STORAGE_KEY)
        return isLanguage(value) ? value : 'en'
    } catch {
        return 'en' // storage blocked (private mode, settings)
    }
}

/** Switch the whole app to this language and remember it for the next visit. */
export function setLanguage(language: Language) {
    void i18n.changeLanguage(language)
}

i18n.on('languageChanged', (language) => {
    if (typeof document !== 'undefined') document.documentElement.lang = language
    try { localStorage.setItem(STORAGE_KEY, language) } catch { /* not remembered, still switched */ }
})

void i18n
    .use(initReactI18next)
    .init({
        resources: { en: { translation: en }, ro: { translation: ro } },
        supportedLngs: LANGUAGES,
        lng: savedLanguage(),
        fallbackLng: 'en',
        interpolation: { escapeValue: false }, // React already escapes text
    })

export default i18n
