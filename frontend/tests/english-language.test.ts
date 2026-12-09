// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

async function freshI18n() {
    vi.resetModules()
    return (await import('../src/i18n'))
}

describe('application language', () => {
    afterEach(() => localStorage.removeItem('language'))

    it('uses English by default', async () => {
        const { default: i18n } = await freshI18n()
        expect(i18n.resolvedLanguage).toBe('en')
        expect(i18n.t('common.loading')).toBe('Loading…')
    })

    it('uses Romanian when it was chosen before', async () => {
        localStorage.setItem('language', 'ro')
        const { default: i18n } = await freshI18n()
        expect(i18n.resolvedLanguage).toBe('ro')
        expect(i18n.t('common.loading')).toBe('Se încarcă…')
    })

    it('ignores an unknown saved language', async () => {
        localStorage.setItem('language', 'xx')
        const { default: i18n } = await freshI18n()
        expect(i18n.resolvedLanguage).toBe('en')
    })

    it('remembers a switch and updates the page language', async () => {
        const { default: i18n, setLanguage } = await freshI18n()
        setLanguage('ro')
        await vi.waitFor(() => expect(i18n.resolvedLanguage).toBe('ro'))
        expect(localStorage.getItem('language')).toBe('ro')
        expect(document.documentElement.lang).toBe('ro')
        setLanguage('en')
    })
})
