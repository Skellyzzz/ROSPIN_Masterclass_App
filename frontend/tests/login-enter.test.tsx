// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../src/App'
import '../src/i18n'

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear() })

it('signs in when Enter is pressed in the password field', async () => {
    window.history.replaceState({}, '', '/login')
    const fetchMock = vi.fn(async () => Response.json({ user: { id: 1, first_name: 'A', last_name: 'B', email: 'a@example.com' }, token: 't', token_type: 'bearer' }))
    vi.stubGlobal('fetch', fetchMock)
    render(<App />)
    const interaction = userEvent.setup()
    await interaction.type(await screen.findByLabelText('Email'), 'a@example.com')
    await interaction.type(screen.getByLabelText('Password'), 'password123{Enter}')
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
})
