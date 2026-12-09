import { useEffect, useState } from 'react'
import { Heart } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { addFavorite, getFavorites, removeFavorite } from '@/api/favorites'

/** Adds or removes one spot from the signed-in user's favourites. Hidden until it knows which it is.
 * Give it key={spotId} so a different spot starts fresh. */
export default function FavoriteButton({ spotId }: { spotId: number }) {
    const { t } = useTranslation()
    const [saved, setSaved] = useState<boolean | null>(null)
    const [busy, setBusy] = useState(false)
    const [failed, setFailed] = useState(false)

    useEffect(() => {
        const controller = new AbortController()
        getFavorites(controller.signal)
            .then((spots) => { if (!controller.signal.aborted) setSaved(spots.some((spot) => spot.id === spotId)) })
            .catch(() => { if (!controller.signal.aborted) setSaved(false) })
        return () => controller.abort()
    }, [spotId])

    async function toggle() {
        if (busy || saved === null) return
        setBusy(true)
        setFailed(false)
        try {
            await (saved ? removeFavorite(spotId) : addFavorite(spotId))
            setSaved(!saved)
        } catch {
            setFailed(true)
        } finally {
            setBusy(false)
        }
    }

    if (saved === null) return null
    return (
        <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={toggle} disabled={busy} aria-pressed={saved}
                className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua disabled:opacity-50 ${saved ? 'border-aqua bg-aqua/15 text-aqua' : 'border-white/30 hover:bg-white/10'}`}>
                <Heart size={18} aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
                {t(saved ? 'favorites.saved' : 'favorites.add')}
            </button>
            {failed && <p role="alert" className="text-sm text-warn">{t('favorites.toggleError')}</p>}
        </div>
    )
}
