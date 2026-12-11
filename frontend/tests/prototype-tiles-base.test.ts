import { describe, expect, it } from 'vitest'
import { tilesBase } from '../../gis/outputs/webapp/tiles-base.js'

describe('prototype 3D tiles per area', () => {
  const meta = {
    areas: {
      east_coast: { tiles: 'tiles/' },
      porto_cristo: { tiles: 'tiles/porto_cristo/' },
      hosted: { tiles: 'https://tiles.example.org/hosted/' },
    },
  }

  it('uses each area\'s own tile folder or URL', () => {
    expect(tilesBase(meta, 'east_coast')).toBe('tiles/')
    expect(tilesBase(meta, 'porto_cristo')).toBe('tiles/porto_cristo/')
    expect(tilesBase(meta, 'hosted')).toBe('https://tiles.example.org/hosted/')
  })

  it('falls back to tiles/ for an old spots.js without areas', () => {
    expect(tilesBase({ wave_point: { lat: 39.5, lon: 3.3 } }, undefined)).toBe('tiles/')
    expect(tilesBase(undefined, 'east_coast')).toBe('tiles/')
    expect(tilesBase({ areas: { x: { tiles: '' } } }, 'x')).toBe('tiles/')
  })
})
