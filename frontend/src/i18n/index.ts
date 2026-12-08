// Translations: import this file once (main.tsx), then use `const { t } = useTranslation()` in components.
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import en from './locales/en'

export const LANGUAGES = ['en'] as const
export type Language = (typeof LANGUAGES)[number]

void i18n
    .use(initReactI18next)
    .init({
        resources: { en: { translation: en } },
        supportedLngs: LANGUAGES,
        lng: 'en',
        fallbackLng: 'en',
        interpolation: { escapeValue: false }, // React already escapes text
    })

export default i18n
