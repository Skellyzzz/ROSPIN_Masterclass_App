import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import heroImg from '@/assets/hero-cliff.png'

export default function Hero() {
    const { t } = useTranslation()
    return (
        <section className="relative isolate overflow-hidden">
            <img src={heroImg} alt="" className="absolute inset-0 -z-20 h-full w-full object-cover object-top" />
            <div className="absolute inset-0 -z-10 bg-night/75" />
            <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 md:flex md:min-h-[85vh] md:items-center md:py-24">
                <div>
                    <h1 className="font-display text-4xl font-bold leading-tight sm:text-5xl lg:text-6xl">
                        {t('landing.heroLine1')}
                        <br />
                        {t('landing.heroLine2')}
                    </h1>
                    <p className="mt-6 max-w-prose text-lg text-white/75">
                        {t('landing.heroText')}
                    </p>
                    <div className="mt-8 flex flex-wrap gap-3">
                        <Link
                            to="/signup"
                            className="rounded-xl bg-sky px-6 py-3 font-semibold text-night hover:brightness-110"
                        >
                            {t('nav.getStarted')}
                        </Link>
                        <Link
                            to="/login"
                            className="rounded-xl border border-white/15 px-6 py-3 font-semibold hover:bg-white/10"
                        >
                            {t('nav.signIn')}
                        </Link>
                    </div>
                </div>

            </div>
        </section>
    )
}