// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup } from '@testing-library/react'
import MapExplorerPage from '@/components/pages/MapExplorerPage'
import { getSpots } from '@/api/spots'

vi.mock('@/api/spots', () => ({ getSpots: vi.fn() }))
vi.mock('@/components/map/SpotMap', () => ({ default: ({ spots }: { spots: unknown[] }) => <div data-testid="markers">{spots.length}</div> }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, values?: { count?: number; total?: number }) => values?.count === undefined ? key : `${key}:${values.count}/${values.total}` }) }))

afterEach(() => { cleanup(); vi.resetAllMocks() })

describe('MapExplorerPage', () => {
    it('filters spots together and resets filters', async () => {
        vi.mocked(getSpots).mockResolvedValue({ type: 'FeatureCollection', features: [
            { type: 'Feature', id: 1, geometry: { type: 'Point', coordinates: [2, 39] }, properties: { id: 1, area: 'east_coast', source_id: 1, safety: 'promising', difficulty: 1, height_m: 5 } },
            { type: 'Feature', id: 2, geometry: { type: 'Point', coordinates: [3, 39] }, properties: { id: 2, area: 'east_coast', source_id: 2, safety: 'unsafe', difficulty: 4, height_m: 10 } },
        ] })
        render(<MapExplorerPage />)
        await waitFor(() => expect(screen.getByTestId('markers').textContent).toBe('2'))
        expect(screen.getByText('map.count:2/2')).toBeTruthy()
        fireEvent.click(screen.getByLabelText('safety.unsafe'))
        expect(screen.getByText('map.count:1/2')).toBeTruthy()
        fireEvent.change(screen.getByLabelText('map.height'), { target: { value: '11' } })
        expect(screen.getByText('map.empty')).toBeTruthy()
        fireEvent.click(screen.getByText('map.reset'))
        expect(screen.getByTestId('markers').textContent).toBe('2')
    })

    it('retries a failed request and aborts on unmount', async () => {
        vi.mocked(getSpots).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ type: 'FeatureCollection', features: [] })
        const view = render(<MapExplorerPage />)
        await screen.findByRole('alert')
        fireEvent.click(screen.getByText('map.retry'))
        await waitFor(() => expect(getSpots).toHaveBeenCalledTimes(2))
        const signal = vi.mocked(getSpots).mock.calls[1][1]!
        view.unmount()
        expect(signal.aborted).toBe(true)
    })
})