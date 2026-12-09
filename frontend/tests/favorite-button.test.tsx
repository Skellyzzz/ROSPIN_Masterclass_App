// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import FavoriteButton from '../src/components/spots/FavoriteButton'
import { addFavorite, getFavorites, removeFavorite } from '../src/api/favorites'
import '../src/i18n'

vi.mock('../src/api/favorites', () => ({ getFavorites: vi.fn(), addFavorite: vi.fn(), removeFavorite: vi.fn() }))
const list = vi.mocked(getFavorites)
const add = vi.mocked(addFavorite)
const remove = vi.mocked(removeFavorite)
const saved = { type: 'Feature' as const, id: 7, geometry: { type: 'Point' as const, coordinates: [0, 0] as [number, number] }, properties: { id: 7, safety: 'caution' as const, difficulty: 1 as const, height_m: 5 } }
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('adds a spot that is not a favourite yet', async () => {
    list.mockResolvedValue([])
    add.mockResolvedValue(undefined)
    render(<FavoriteButton spotId={3} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add to favorites' }))
    expect(await screen.findByRole('button', { name: 'In your favorites' })).toHaveAttribute('aria-pressed', 'true')
    expect(add).toHaveBeenCalledWith(3)
})

it('removes a spot that is already a favourite', async () => {
    list.mockResolvedValue([saved])
    remove.mockResolvedValue(undefined)
    render(<FavoriteButton spotId={7} />)
    fireEvent.click(await screen.findByRole('button', { name: 'In your favorites' }))
    expect(await screen.findByRole('button', { name: 'Add to favorites' })).toBeVisible()
    expect(remove).toHaveBeenCalledWith(7)
})

it('explains a failed change and keeps the state', async () => {
    list.mockResolvedValue([])
    add.mockRejectedValue(new Error('offline'))
    render(<FavoriteButton spotId={3} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Add to favorites' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not update your favorites')
    expect(screen.getByRole('button', { name: 'Add to favorites' })).toBeVisible()
})
