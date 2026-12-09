// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import type { SpotFeature } from '../src/api/types'
import FavoritesPage from '../src/components/pages/FavoritesPage'
import { getFavorites as getSaved, removeFavorite } from '../src/api/favorites'
import '../src/i18n'

vi.mock('../src/api/favorites', () => ({ getFavorites: vi.fn(), removeFavorite: vi.fn() }))
const getFavorites = vi.mocked(getSaved)
const remove = vi.mocked(removeFavorite)
const spots: SpotFeature[] = [
    { type: 'Feature', id: 2, geometry: { type: 'Point', coordinates: [3.1, 39.1] }, properties: { id: 2, safety: 'caution', difficulty: 2, height_m: 5 } },
    { type: 'Feature', id: 1, geometry: { type: 'Point', coordinates: [3.2, 39.2] }, properties: { id: 1, safety: 'promising', difficulty: 1, height_m: 12 } },
]
function showPage() {
    return render(<MemoryRouter initialEntries={['/favourites']}><Routes><Route path="/favourites" element={<FavoritesPage />} /><Route path="/map" element={<p>Map destination</p>} /><Route path="/spot" element={<p>Spot destination</p>} /></Routes></MemoryRouter>)
}
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.restoreAllMocks() })

it('renders cards, searches by location, filters and sorts', async () => {
    getFavorites.mockResolvedValue(spots)
    showPage()
    expect(await screen.findByText('Total favorites: 2')).toBeVisible()
    expect(screen.getByText('Spot 1')).toBeVisible()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '39.1' } })
    expect(screen.getByText('Spot 2')).toBeVisible()
    expect(screen.queryByText('Spot 1')).not.toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Filter by safety'), { target: { value: 'promising' } })
    expect(screen.getByText('Spot 1')).toBeVisible()
    expect(screen.queryByText('Spot 2')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Filter by safety'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'height' } })
    expect(within(screen.getAllByRole('listitem')[0]).getByText('Spot 1')).toBeVisible()
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'name' } })
    expect(within(screen.getAllByRole('listitem')[0]).getByText('Spot 1')).toBeVisible()
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'recent' } })
    expect(within(screen.getAllByRole('listitem')[0]).getByText('Spot 2')).toBeVisible()
})

it('confirms removal and navigates to spot details', async () => {
    getFavorites.mockResolvedValue(spots)
    remove.mockResolvedValue(undefined)
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    showPage()
    expect(await screen.findByText('Spot 2')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Remove Spot 2' }))
    await waitFor(() => expect(screen.queryByText('Spot 2')).not.toBeInTheDocument())
    expect(remove).toHaveBeenCalledWith(2)
    const details = screen.getByRole('link', { name: 'View details for Spot 1' })
    expect(details).toHaveAttribute('href', '/spot?id=1')
    fireEvent.click(details)
    expect(screen.getByText('Spot destination')).toBeVisible()
})

it('shows an empty state and navigates to the map', async () => {
    getFavorites.mockResolvedValue([])
    showPage()
    expect(await screen.findByRole('heading', { name: 'No favorites yet' })).toBeVisible()
    fireEvent.click(screen.getByRole('link', { name: 'Explore spots' }))
    expect(screen.getByText('Map destination')).toBeVisible()
})

it('handles loading, errors, retry and cancellation', async () => {
    getFavorites.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(spots)
    const { unmount } = showPage()
    expect(screen.getByRole('status')).toHaveTextContent('Loading')
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('Spot 1')).toBeVisible()
    const signal = getFavorites.mock.calls[1][0]
    unmount()
    expect(signal?.aborted).toBe(true)
})

it('keeps a spot and explains when removing fails', async () => {
    getFavorites.mockResolvedValue(spots)
    remove.mockRejectedValue(new Error('offline'))
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    showPage()
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Spot 2' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not remove Spot 2')
    expect(screen.getByText('Spot 2')).toBeVisible()
})
