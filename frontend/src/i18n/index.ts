// Translations: import this file once (main.tsx), then use `const { t } = useTranslation()` in components.
//   t('safety.unsafe')                              -> "Unsafe" / "Nesigur"
//   t(`issues.${issue.code}`, issue.values)         -> the issue as a sentence, with its numbers
// The language is picked from the user's last choice (localStorage), else the browser's, else English.
// Change it with i18n.changeLanguage('ro').
import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'

import en from './locales/en'
import ro from './locales/ro'

export const LANGUAGES = ['en', 'ro'] as const
export type Language = (typeof LANGUAGES)[number]

void i18n
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
        resources: { en: { translation: en }, ro: { translation: ro } },
        supportedLngs: LANGUAGES,
        nonExplicitSupportedLngs: true, // "ro-RO" from the browser counts as "ro"
        fallbackLng: 'en',
        detection: {
            order: ['localStorage', 'navigator'],
            caches: ['localStorage'],
            lookupLocalStorage: 'language',
        },
        interpolation: { escapeValue: false }, // React already escapes text
    })

export default i18n
