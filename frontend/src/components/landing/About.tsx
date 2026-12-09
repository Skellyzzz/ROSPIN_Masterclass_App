import { useTranslation } from 'react-i18next'

export default function About() {
    const { t } = useTranslation()
    return (
        <section id="about" className="scroll-mt-16 border-y border-white/10 bg-panel/50">
            <div className="mx-auto grid max-w-6xl gap-6 px-4 py-16 sm:px-6 md:grid-cols-2 md:gap-12 md:py-24">
                <h2 className="font-display text-3xl font-bold">
                    {t('landing.aboutTitle')}
                </h2>
                <div className="max-w-prose space-y-4 text-white/75">
                    <p>
                        {t('landing.about1')}
                    </p>
                    <p>
                        {t('landing.about2')}
                    </p>
                </div>
            </div>
        </section>
    )
}