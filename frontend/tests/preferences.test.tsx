// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import PreferencesPage from '../src/components/pages/PreferencesPage'
import { getSpots } from '../src/api/spots'
import { getPreferences, savePreferences } from '../src/api/preferences'
import '../src/i18n'

vi.mock('../src/api/spots', () => ({ getSpots: vi.fn() }))
vi.mock('../src/api/preferences', () => ({ getPreferences: vi.fn(), savePreferences: vi.fn() }))
const spots = vi.mocked(getSpots)
const load = vi.mocked(getPreferences)
const save = vi.mocked(savePreferences)
const collection = (heights: number[]) => ({ type: 'FeatureCollection' as const, features: heights.map((height_m, id) => ({ type: 'Feature' as const, id, geometry: { type: 'Point' as const, coordinates: [0, 0] as [number, number] }, properties: { id, height_m, safety: 'caution' as const, difficulty: 1 as const } })) })
const empty = { level: null, max_height_m: null, max_walk_m: null }

beforeEach(() => { spots.mockResolvedValue(collection([2, 15])) })
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('shows the saved preferences', async () => {
    load.mockResolvedValue({ level: 'intermediate', max_height_m: 7, max_walk_m: 300 })
    render(<PreferencesPage />)
    expect(await screen.findByRole('radio', { name: /Intermediate/ })).toBeChecked()
    expect(await screen.findByRole('slider', { name: 'Maximum jump height' })).toHaveValue('7')
    expect(screen.getByRole('spinbutton', { name: 'Maximum walking distance' })).toHaveValue(300)
})

it('saves the choices, with "no limit" as null', async () => {
    load.mockResolvedValue(empty)
    save.mockImplementation(async (value) => value)
    render(<PreferencesPage />)
    const slider = await screen.findByRole('slider', { name: 'Maximum jump height' })
    expect(slider).toHaveAttribute('min', '2')
    expect(slider).toHaveAttribute('max', '15')
    expect(screen.getByText('No limit')).toBeVisible()
    fireEvent.click(screen.getByRole('radio', { name: /Advanced/ }))
    fireEvent.change(slider, { target: { value: '7' } })
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Maximum walking distance' }), { target: { value: '100' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }))
    expect(await screen.findByText('Preferences saved.')).toBeVisible()
    expect(save).toHaveBeenCalledWith({ level: 'advanced', max_height_m: 7, max_walk_m: 100 })

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Maximum walking distance' }), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }))
    await waitFor(() => expect(save).toHaveBeenLastCalledWith({ level: 'advanced', max_height_m: null, max_walk_m: null }))
})

it('explains a failed save', async () => {
    load.mockResolvedValue(empty)
    save.mockRejectedValue(new Error('offline'))
    render(<PreferencesPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Save preferences' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save your preferences')
})

it('retries when the saved preferences cannot be loaded', async () => {
    load.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(empty)
    render(<PreferencesPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load your saved preferences.')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByRole('button', { name: 'Save preferences' })).toBeVisible()
    expect(load).toHaveBeenCalledTimes(2)
})

it('handles spot heights failing and being empty', async () => {
    load.mockResolvedValue(empty)
    spots.mockReset()
    spots.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(collection([]))
    render(<PreferencesPage />)
    expect(await screen.findByText('Unable to load spot heights.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('No spot heights available yet.')).toBeVisible()
})

it('aborts its requests on unmount', async () => {
    load.mockImplementation(() => new Promise(() => {}))
    spots.mockImplementation(() => new Promise(() => {}))
    const { unmount } = render(<PreferencesPage />)
    await waitFor(() => expect(load).toHaveBeenCalled())
    const signals = [load.mock.calls[0][0], spots.mock.calls[0][1]]
    unmount()
    expect(signals.every((signal) => signal?.aborted)).toBe(true)
})

it('can clear a chosen experience level', async () => {
    load.mockResolvedValue({ level: 'beginner', max_height_m: null, max_walk_m: null })
    save.mockImplementation(async (value) => value)
    render(<PreferencesPage />)
    expect(await screen.findByRole('radio', { name: /Beginner/ })).toBeChecked()
    fireEvent.click(screen.getByRole('button', { name: 'Clear experience level' }))
    expect(screen.getByRole('radio', { name: /Beginner/ })).not.toBeChecked()
    expect(screen.queryByRole('button', { name: 'Clear experience level' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save preferences' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith({ level: null, max_height_m: null, max_walk_m: null }))
})
