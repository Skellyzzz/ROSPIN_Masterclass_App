import { useTranslation } from 'react-i18next'

export function PlaceholderPage({ title }: { title: string }) {
    const { t } = useTranslation()
    return <section><h1 className="font-display text-3xl font-bold">{title}</h1><p className="mt-4 text-white/80">{t('pages.comingSoon')}</p></section>
}

export function NotFoundPage() {
    const { t } = useTranslation()
    return <section><h1 className="font-display text-3xl font-bold">{t('pages.notFoundTitle')}</h1><p className="mt-4 text-white/80">{t('pages.notFoundText')}</p></section>
}