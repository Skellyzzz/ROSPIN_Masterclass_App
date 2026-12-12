import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, ChevronDown } from 'lucide-react'

export type MapMenuOption = {
    value: string
    label: string
    /** CSS background for a small preview chip (a colour or a gradient); omit for none. */
    swatch?: string
}

/** A dark dropdown for the map's corner controls: a button showing the current choice, opening a list to pick from.
 * Arrow keys, Home and End move through the list, Enter picks, Escape or a click outside closes it. */
export default function MapMenu({ label, icon, options, value, onChange, testId }: {
    label: string
    icon: ReactNode
    options: MapMenuOption[]
    value: string
    onChange: (value: string) => void
    testId?: string
}) {
    const [open, setOpen] = useState(false)
    const root = useRef<HTMLDivElement>(null)
    const button = useRef<HTMLButtonElement>(null)
    const items = useRef<(HTMLButtonElement | null)[]>([])
    const listId = useId()
    // An unknown value (say, a saved layer that is no longer offered) shows as the first option.
    const current = options.find((option) => option.value === value) ?? options[0]
    const withSwatches = options.some((option) => option.swatch)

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
        items.current[Math.max(0, options.findIndex((option) => option.value === current?.value))]?.focus()
        return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey) }
    }, [open, options, current?.value])

    function choose(next: string) {
        onChange(next)
        setOpen(false)
        button.current?.focus()
    }

    function onListKey(event: KeyboardEvent<HTMLDivElement>) {
        const last = options.length - 1
        const index = items.current.findIndex((item) => item === document.activeElement)
        const next = event.key === 'ArrowDown' ? (index + 1) % options.length
            : event.key === 'ArrowUp' ? (index - 1 + options.length) % options.length
            : event.key === 'Home' ? 0
            : event.key === 'End' ? last
            : null
        if (next === null) return
        event.preventDefault()
        items.current[next]?.focus()
    }

    function chip(swatch: string | undefined) {
        if (!withSwatches) return null
        return swatch
            ? <span aria-hidden="true" className="h-3 w-6 shrink-0 rounded-sm ring-1 ring-white/25" style={{ background: swatch }} />
            : <span aria-hidden="true" className="h-3 w-6 shrink-0 rounded-sm border border-dashed border-white/35" />
    }

    return (
        <div ref={root} data-testid={testId} className="relative">
            <button
                ref={button}
                type="button"
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={open ? listId : undefined}
                aria-label={`${label}: ${current?.label ?? ''}`}
                onClick={() => setOpen((isOpen) => !isOpen)}
                onKeyDown={(event) => { if (event.key === 'ArrowDown' && !open) { event.preventDefault(); setOpen(true) } }}
                className="flex min-h-11 items-center gap-2 rounded-xl border border-white/15 bg-slate-900/90 px-3 text-sm font-semibold text-white shadow-lg shadow-black/40 backdrop-blur-sm transition-colors hover:bg-slate-800/95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua"
            >
                <span aria-hidden="true" className="text-aqua">{icon}</span>
                {current?.swatch && chip(current.swatch)}
                <span className="max-w-[11rem] truncate">{current?.label}</span>
                <ChevronDown size={16} aria-hidden="true" className={`shrink-0 text-white/70 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && (
                <div
                    id={listId}
                    role="listbox"
                    aria-label={label}
                    onKeyDown={onListKey}
                    className="absolute right-0 z-[600] mt-2 max-h-[min(60vh,26rem)] w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-white/10 bg-slate-900/95 py-1.5 shadow-2xl shadow-black/60 backdrop-blur-sm"
                >
                    {options.map((option, index) => {
                        const selected = option.value === current?.value
                        return (
                            <button
                                key={option.value || '__none'}
                                ref={(element) => { items.current[index] = element }}
                                type="button"
                                role="option"
                                aria-selected={selected}
                                data-value={option.value}
                                onClick={() => choose(option.value)}
                                className={`flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-white/10 focus-visible:bg-white/10 focus-visible:outline-none ${selected ? 'font-semibold text-aqua' : 'text-white/90'}`}
                            >
                                {chip(option.swatch)}
                                <span className="min-w-0 flex-1">{option.label}</span>
                                <Check size={16} aria-hidden="true" className={`shrink-0 ${selected ? '' : 'invisible'}`} />
                            </button>
                        )
                    })}
                </div>
            )}
        </div>
    )
}
