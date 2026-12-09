import { Droplets, Mountain, Satellite } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const features = [
    {
        icon: Mountain,
        title: 'landing.spotsTitle',
        text: 'landing.spotsText',
    },
    {
        icon: Droplets,
        title: 'landing.waterTitle',
        text: 'landing.waterText',
    },
    {
        icon: Satellite,
        title: 'landing.oilTitle',
        text: 'landing.oilText',
    },
] as const

export default function Features() {
    const { t } = useTranslation()
    return (
        <section id="features" className="scroll-mt-16">
            <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:py-24">
                <h2 className="font-display text-3xl font-bold">{t('landing.featuresTitle')}</h2>

                <div className="mt-10 grid gap-5 md:grid-cols-3">
                    {features.map(({ icon: Icon, title, text }) => (
                        <article
                            key={title}
                            className="rounded-2xl border border-white/10 bg-panel p-6"
                        >
                            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky/15 text-sky">
                                <Icon size={26} aria-hidden="true" />
                            </div>
                            <h3 className="mt-5 font-display text-xl font-bold">{t(title)}</h3>
                            <p className="mt-2 text-white/75">{t(text)}</p>
                        </article>
                    ))}
                </div>
            </div>
        </section>
    )
}