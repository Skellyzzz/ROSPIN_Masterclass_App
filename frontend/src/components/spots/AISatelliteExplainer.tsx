import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '@/api/client'
import { chatAboutSpot } from '@/api/aiExplainer'
import type { SpotChatMessage, SpotDetail, SpotLayerId } from '@/api/types'
import { loadMapLayers, saveMapLayerId, type MapLayer } from '@/components/map/mapLayers'

const SUPPORTED_LAYER_IDS: SpotLayerId[] = [
    'estimated_depth', 'turbidity', 'foam_frequency', 'seabed_type', 'wave_exposure', 'sentinel2',
]

type ChatMessage = SpotChatMessage & { id: number }
type ChatRequest = { layer_id: SpotLayerId; message: string; history: SpotChatMessage[] }

export default function AISatelliteExplainer({ spot }: { spot: SpotDetail }) {
    const { t, i18n } = useTranslation()
    const [layers, setLayers] = useState<MapLayer[]>([])
    const [messages, setMessages] = useState<ChatMessage[]>([])
    const [selectedLayerId, setSelectedLayerId] = useState<SpotLayerId | null>(null)
    const [optionsVisible, setOptionsVisible] = useState(true)
    const [draft, setDraft] = useState('')
    const [pending, setPending] = useState(false)
    const [error, setError] = useState(false)
    const [retryRequest, setRetryRequest] = useState<ChatRequest | null>(null)
    const nextMessageId = useRef(0)
    const endOfMessages = useRef<HTMLDivElement | null>(null)
    const language = i18n.resolvedLanguage?.startsWith('ro') ? 'ro' : 'en'

    useEffect(() => {
        const controller = new AbortController()
        loadMapLayers(controller.signal).then((loaded) => {
            if (!controller.signal.aborted) setLayers(loaded.filter((layer) => SUPPORTED_LAYER_IDS.includes(layer.id as SpotLayerId)))
        })
        return () => controller.abort()
    }, [])

    useEffect(() => {
        endOfMessages.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' })
    }, [messages, pending])

    const layerLabel = (layer: MapLayer) => t(`map.layerNames.${layer.id}`, { defaultValue: layer.name })
    const addMessage = (message: Omit<ChatMessage, 'id'>) => ({ ...message, id: nextMessageId.current++ })

    async function requestReply(request: ChatRequest) {
        setPending(true)
        setError(false)
        setRetryRequest(request)
        try {
            const response = await chatAboutSpot(spot.id, { ...request, language })
            setMessages((current) => [...current, addMessage({ role: 'assistant', content: response.reply })])
            setError(false)
        } catch (reason) {
            setError(true)
            if (reason instanceof ApiError) console.error('Spot layer chat failed:', reason.message)
        } finally {
            setPending(false)
        }
    }

    async function selectLayer(layer: MapLayer, index: number) {
        if (pending) return
        const layerId = layer.id as SpotLayerId
        const label = layerLabel(layer)
        const history = messages.map(({ role, content }) => ({ role, content }))
        setSelectedLayerId(layerId)
        setOptionsVisible(false)
        setError(false)
        saveMapLayerId(layerId)
        setMessages((current) => [...current, addMessage({ role: 'user', content: `${index + 1}. ${label}` })])
        await requestReply({
            layer_id: layerId,
            message: language === 'ro'
                ? `Explică acest strat și valorile disponibile pentru locul selectat.`
                : 'Explain this layer and the available values for the selected spot.',
            history,
        })
    }

    function findLayerChoice(value: string): { layer: MapLayer; index: number } | null {
        const normalized = value.trim().toLocaleLowerCase()
        const numeric = /^([1-6])(?:[.)])?$/.exec(normalized)
        if (numeric) {
            const index = Number(numeric[1]) - 1
            return layers[index] ? { layer: layers[index], index } : null
        }
        const index = layers.findIndex((layer) => layerLabel(layer).toLocaleLowerCase() === normalized || layer.name.toLocaleLowerCase() === normalized)
        return index >= 0 ? { layer: layers[index], index } : null
    }

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault()
        const content = draft.trim()
        if (!content || pending) return
        setDraft('')

        if (!selectedLayerId) {
            const choice = findLayerChoice(content)
            if (choice) {
                await selectLayer(choice.layer, choice.index)
                return
            }
            setMessages((current) => [
                ...current,
                addMessage({ role: 'user', content }),
                addMessage({ role: 'assistant', content: t('aiChat.chooseLayerFirst') }),
            ])
            setOptionsVisible(true)
            return
        }

        const history = messages.map(({ role, content: previous }) => ({ role, content: previous }))
        setMessages((current) => [...current, addMessage({ role: 'user', content })])
        await requestReply({ layer_id: selectedLayerId, message: content, history })
    }

    const selectedLayer = layers.find((layer) => layer.id === selectedLayerId)
    const errorMessage = error
        ? t('aiChat.error')
        : ''

    return <section aria-labelledby={`ai-chat-title-${spot.id}`} className="space-y-4 rounded-xl border border-aqua/30 bg-panel p-4 sm:p-5">
        <div>
            <h2 id={`ai-chat-title-${spot.id}`} className="text-xl font-semibold">{t('aiChat.title')}</h2>
            <p className="mt-1 text-sm text-white/75">{t('aiChat.subtitle')}</p>
        </div>

        <div className="max-h-[min(60vh,34rem)] space-y-3 overflow-y-auto rounded-lg bg-slate-950/25 p-3 sm:p-4" role="log" aria-live="polite" aria-relevant="additions text">
            <div className="max-w-[90%] rounded-xl rounded-tl-sm border border-white/10 bg-white/[0.07] p-3 text-sm leading-relaxed text-white/90">
                {t('aiChat.greeting')}
            </div>
            {messages.map((message) => <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <p className={`max-w-[90%] whitespace-pre-wrap rounded-xl p-3 text-sm leading-relaxed ${message.role === 'user' ? 'rounded-tr-sm bg-aqua/20 text-white' : 'rounded-tl-sm border border-white/10 bg-white/[0.07] text-white/90'}`}>
                    {message.content}
                </p>
            </div>)}

            {optionsVisible && <div className="space-y-2 pl-1">
                {layers.length === 0
                    ? <p className="text-sm text-white/65">{t('aiChat.layersLoading')}</p>
                    : <>
                        <p className="text-xs font-semibold uppercase tracking-wide text-white/55">{t('aiChat.chooseLayer')}</p>
                        <div className="flex flex-wrap gap-2">
                            {layers.map((layer, index) => <button
                                key={layer.id}
                                type="button"
                                disabled={pending}
                                aria-pressed={selectedLayerId === layer.id}
                                onClick={() => void selectLayer(layer, index)}
                                className="min-h-10 rounded-full border border-aqua/35 bg-slate-800/80 px-3 py-2 text-left text-sm text-white hover:border-aqua hover:bg-aqua/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-aqua disabled:opacity-50"
                            >
                                <span className="mr-1.5 font-semibold text-aqua">{index + 1}.</span>{layerLabel(layer)}
                            </button>)}
                        </div>
                    </>}
            </div>}

            {selectedLayer && <div className="text-xs text-aqua/90">{t('aiChat.currentLayer', { layer: layerLabel(selectedLayer) })}</div>}
            {pending && <div className="max-w-[90%] rounded-xl rounded-tl-sm border border-white/10 bg-white/[0.07] p-3 text-sm text-white/70" role="status">{t('aiChat.thinking')}</div>}
            <div ref={endOfMessages} />
        </div>

        {error && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200/20 bg-amber-100/5 px-3 py-2 text-sm text-amber-100" role="alert">
            <span>{errorMessage}</span>
            {retryRequest && <button type="button" className="min-h-10 font-semibold underline underline-offset-2" disabled={pending} onClick={() => void requestReply(retryRequest)}>{t('aiChat.retry')}</button>}
        </div>}

        {selectedLayer && !optionsVisible && <button type="button" disabled={pending} onClick={() => setOptionsVisible(true)} className="min-h-10 text-sm text-aqua underline underline-offset-2 disabled:opacity-50">{t('aiChat.changeLayer')}</button>}

        <form className="flex items-end gap-2" onSubmit={(event) => void submit(event)}>
            <label className="sr-only" htmlFor={`ai-chat-input-${spot.id}`}>{t('aiChat.inputLabel')}</label>
            <textarea
                id={`ai-chat-input-${spot.id}`}
                rows={1}
                maxLength={1200}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                        event.preventDefault()
                        event.currentTarget.form?.requestSubmit()
                    }
                }}
                placeholder={selectedLayer ? t('aiChat.followupPlaceholder') : t('aiChat.inputPlaceholder')}
                disabled={pending || layers.length === 0}
                className="max-h-32 min-h-11 flex-1 resize-y rounded-lg border border-white/15 bg-slate-950/50 px-3 py-2 text-sm text-white placeholder:text-white/45 focus:border-aqua focus:outline-none disabled:opacity-50"
            />
            <button type="submit" disabled={pending || layers.length === 0 || !draft.trim()} className="min-h-11 rounded-lg bg-aqua px-4 font-semibold text-slate-950 hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50">
                {pending ? t('aiChat.sending') : t('aiChat.send')}
            </button>
        </form>
    </section>
}
