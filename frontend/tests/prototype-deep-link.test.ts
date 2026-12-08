import { describe, expect, it, vi } from 'vitest'
import { openLinkedSpot } from '../../gis/outputs/webapp/deep-link.js'

describe('prototype deep link', () => {
  const features = [{ properties: { id: 42 } }]

  it('opens the requested spot in 3D', () => {
    const open = vi.fn()
    expect(openLinkedSpot('#punct-42', features, true, open)).toBe('opened')
    expect(open).toHaveBeenCalledWith(features[0].properties)
  })

  it('handles missing spots and unavailable WebGL without opening 3D', () => {
    const open = vi.fn()
    expect(openLinkedSpot('#punct-99', features, true, open)).toBe('not-found')
    expect(openLinkedSpot('#punct-42', features, false, open)).toBe('unavailable')
    expect(openLinkedSpot('#other', features, true, open)).toBe('none')
    expect(open).not.toHaveBeenCalled()
  })
})