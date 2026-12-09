import { useTranslation } from 'react-i18next'
import { LANGUAGES, setLanguage } from '@/i18n'

/** EN / RO buttons. The choice applies at once and is remembered for the next visit. */
export default function LanguageSwitch({ className = '' }: { className?: string }) {
    const { t, i18n } = useTranslation()
    const current = i18n.resolvedLanguage
    return (
        <div role="group" aria-label={t('nav.language')} className={`inline-flex rounded-lg border border-white/15 p-0.5 ${className}`}>
            {LANGUAGES.map((language) => (
                <button key={language} type="button" lang={language} aria-pressed={current === language} title={t(`language.${language}`)}
                    onClick={() => setLanguage(language)}
                    className={`min-h-9 min-w-10 rounded-md px-2 text-sm font-semibold uppercase focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua ${current === language ? 'bg-sky text-night' : 'text-white/80 hover:bg-white/10'}`}>
                    <span aria-hidden="true">{language}</span><span className="sr-only">{t(`language.${language}`)}</span>
                </button>
            ))}
        </div>
    )
}
