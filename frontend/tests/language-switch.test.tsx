// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it } from 'vitest'
import App from '../src/App'
import i18n, { setLanguage } from '../src/i18n'

afterEach(() => { cleanup(); setLanguage('en'); localStorage.removeItem('language') })

it('switches the landing page to Romanian and back from the menu', async () => {
    window.history.replaceState({}, '', '/')
    render(<App />)
    const interaction = userEvent.setup()
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Dive deeper.')

    const [button] = screen.getAllByRole('button', { name: 'Language: English' })
    await interaction.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menuitemradio', { name: 'English' })).toHaveAttribute('aria-checked', 'true')
    await interaction.click(screen.getByRole('menuitemradio', { name: 'Română' }))

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Explorează mai adânc.')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(i18n.resolvedLanguage).toBe('ro')
    expect(localStorage.getItem('language')).toBe('ro')

    await interaction.click(screen.getAllByRole('button', { name: 'Limbă: Română' })[0])
    await interaction.click(screen.getByRole('menuitemradio', { name: 'English' }))
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Dive deeper.')
})

it('closes the menu with Escape and moves with the arrow keys', async () => {
    window.history.replaceState({}, '', '/')
    render(<App />)
    const interaction = userEvent.setup()
    const [button] = await screen.findAllByRole('button', { name: 'Language: English' })
    await interaction.click(button)
    expect(screen.getByRole('menuitemradio', { name: 'English' })).toHaveFocus()
    await interaction.keyboard('{ArrowDown}')
    expect(screen.getByRole('menuitemradio', { name: 'Română' })).toHaveFocus()
    await interaction.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(button).toHaveFocus()
})

it('translates the sign-in form', async () => {
    setLanguage('ro')
    window.history.replaceState({}, '', '/login')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Autentificare' })).toBeVisible()
    expect(screen.getByLabelText('Parolă')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Ai uitat parola?' })).toBeVisible()
})
