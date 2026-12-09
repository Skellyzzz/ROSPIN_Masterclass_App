// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import App from '../src/App'
import i18n, { setLanguage } from '../src/i18n'

afterEach(() => { cleanup(); setLanguage('en'); localStorage.removeItem('language') })

it('switches the landing page to Romanian and back', async () => {
    window.history.replaceState({}, '', '/')
    render(<App />)
    const interaction = userEvent.setup()
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Dive deeper.')
    const group = screen.getAllByRole('group', { name: 'Language' })[0]
    await interaction.click(within(group).getByRole('button', { name: 'Română' }))
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Explorează mai adânc.')
    expect(i18n.resolvedLanguage).toBe('ro')
    expect(localStorage.getItem('language')).toBe('ro')
    const romanian = screen.getAllByRole('group', { name: 'Limbă' })[0]
    expect(within(romanian).getByRole('button', { name: 'Română' })).toHaveAttribute('aria-pressed', 'true')
    await interaction.click(within(romanian).getByRole('button', { name: 'English' }))
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Dive deeper.')
})

it('translates the sign-in form', async () => {
    setLanguage('ro')
    window.history.replaceState({}, '', '/login')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Autentificare' })).toBeVisible()
    expect(screen.getByLabelText('Parolă')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Ai uitat parola?' })).toBeVisible()
})
