// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import PreferencesPage from '../src/components/pages/PreferencesPage'
import { getSpots } from '../src/api/spots'
import '../src/i18n'

vi.mock('../src/api/spots', () => ({ getSpots: vi.fn() }))
const mocked = vi.mocked(getSpots)
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('uses actual height bounds and allows temporary selections without pretending to save', async () => {
    mocked.mockResolvedValue({ type: 'FeatureCollection', features: [2, 15].map((height_m, id) => ({ type: 'Feature', id, geometry: { type: 'Point', coordinates: [0, 0] }, properties: { id, height_m, safety: 'caution', difficulty: 1 } })) })
    render(<PreferencesPage />)
    const slider = await screen.findByRole('slider', { name: 'Maximum jump height' })
    expect(slider).toHaveAttribute('min', '2')
    expect(slider).toHaveAttribute('max', '15')
    fireEvent.change(slider, { target: { value: '7' } })
    expect(slider).toHaveValue('7')
    fireEvent.click(screen.getByRole('radio', { name: /Beginner/ }))
    fireEvent.click(screen.getByRole('radio', { name: /Advanced/ }))
    expect(screen.getByRole('radio', { name: /Beginner/ })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: /Advanced/ })).toBeChecked()
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Maximum walking distance' }), { target: { value: '100' } })
    expect(screen.getByText(/Distance from parking, in meters/)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Save preferences' })).toBeDisabled()
    expect(screen.getByText(/cannot be loaded or saved yet/)).toBeVisible()
})

it('handles loading, errors, retry and empty data', async () => {
    mocked.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ type: 'FeatureCollection', features: [] })
    render(<PreferencesPage />)
    expect(screen.getByText('Loading spot heights…')).toBeVisible()
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load spot heights.')
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(await screen.findByText('No spot heights available yet.')).toBeVisible()
    expect(mocked).toHaveBeenCalledTimes(2)
})

it('aborts the spot request on unmount', async () => {
    mocked.mockImplementation(() => new Promise(() => {}))
    const { unmount } = render(<PreferencesPage />)
    await waitFor(() => expect(mocked).toHaveBeenCalled())
    const signal = mocked.mock.calls[0][1]
    unmount()
    expect(signal?.aborted).toBe(true)
})