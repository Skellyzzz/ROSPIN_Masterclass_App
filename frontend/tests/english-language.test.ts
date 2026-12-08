// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

describe('application language', () => {
  afterEach(() => {
    localStorage.removeItem('language')
  })

  it('uses English even when a previous Romanian preference is saved', async () => {
    localStorage.setItem('language', 'ro')
    vi.resetModules()
    const { default: i18n } = await import('../src/i18n')

    expect(i18n.resolvedLanguage).toBe('en')
    expect(i18n.t('common.loading')).toBe('Loading…')
  })
})