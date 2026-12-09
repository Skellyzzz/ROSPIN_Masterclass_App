import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { Check, ChevronDown, Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { LANGUAGES, setLanguage, type Language } from '@/i18n'

/** A globe button showing the current language (EN ▾) that opens a small menu of languages.
 * The choice applies at once and is remembered for the next visit. */
export default function LanguageSwitch({ className = '' }: { className?: string }) {
    const { t, i18n } = useTranslation()
    const current = (i18n.resolvedLanguage ?? 'en') as Language
    const [open, setOpen] = useState(false)
    const root = useRef<HTMLDivElement>(null)
    const button = useRef<HTMLButtonElement>(null)
    const items = useRef<(HTMLButtonElement | null)[]>([])
    const menuId = useId()

    // Close on a click outside or on Escape.
    useEffect(() => {
        if (!open) return
        function onPointer(event: PointerEvent) {
            if (!root.current?.contains(event.target as Node)) setOpen(false)
        }
        function onKey(event: globalThis.KeyboardEvent) {
            if (event.key === 'Escape') { setOpen(false); button.current?.focus() }
        }
        document.addEventListener('pointerdown', onPointer)
        document.addEventListener('keydown', onKey)
        items.current[Math.max(0, LANGUAGES.indexOf(current))]?.focus()
        return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey) }
    }, [open, current])

    function choose(language: Language) {
        setLanguage(language)
        setOpen(false)
        button.current?.focus()
    }

    function onMenuKey(event: KeyboardEvent<HTMLDivElement>) {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
        event.preventDefault()
        const index = items.current.findIndex((item) => item === document.activeElement)
        const next = (index + (event.key === 'ArrowDown' ? 1 : -1) + LANGUAGES.length) % LANGUAGES.length
        items.current[next]?.focus()
    }

    return (
        <div ref={root} className={`relative ${className}`}>
            <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
                aria-label={`${t('nav.language')}: ${t(`language.${current}`)}`} onClick={() => setOpen((value) => !value)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-sm font-semibold text-white/90 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua">
                <Globe size={16} aria-hidden="true" />
                <span className="uppercase">{current}</span>
                <ChevronDown size={14} aria-hidden="true" className={`transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && (
                <div id={menuId} role="menu" aria-label={t('nav.language')} onKeyDown={onMenuKey}
                    className="absolute right-0 z-[70] mt-2 w-44 overflow-hidden rounded-xl border border-white/10 bg-panel py-1 shadow-2xl shadow-black/50">
                    {LANGUAGES.map((language, index) => (
                        <button key={language} ref={(element) => { items.current[index] = element }} type="button" role="menuitemradio"
                            aria-checked={current === language} lang={language} onClick={() => choose(language)}
                            className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none ${current === language ? 'font-semibold text-aqua' : 'text-white/90'}`}>
                            <span>{t(`language.${language}`)}</span>
                            {current === language && <Check size={16} aria-hidden="true" />}
                        </button>
                    ))}
                </div>
            )}
        </div>
    )
}
