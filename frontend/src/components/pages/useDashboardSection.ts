import { useCallback, useEffect, useState } from 'react'

type SectionState<T> =
    | { status: 'loading' }
    | { status: 'error' }
    | { status: 'success'; data: T }

export function useDashboardSection<T>(load: (signal: AbortSignal) => Promise<T>) {
    const [state, setState] = useState<SectionState<T>>({ status: 'loading' })
    const [attempt, setAttempt] = useState(0)
    const retry = useCallback(() => {
        setState({ status: 'loading' })
        setAttempt((value) => value + 1)
    }, [])

    useEffect(() => {
        const controller = new AbortController()
        load(controller.signal).then(
            (data) => { if (!controller.signal.aborted) setState({ status: 'success', data }) },
            () => { if (!controller.signal.aborted) setState({ status: 'error' }) },
        )
        return () => controller.abort()
    }, [load, attempt])

    return { state, retry }
}