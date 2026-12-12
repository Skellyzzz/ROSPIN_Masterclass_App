import { describe, expect, it } from 'vitest'
import { findKnownSpot, knownSpotKey, knownSpots, type KnownSpot } from '../src/data/knownSpots'

describe('known spots match app spots by area + source_id', () => {
  it('every match names its area', () => {
    for (const spot of knownSpots) {
      const match = spot.matched_pipeline_spot
      if (match) expect(knownSpotKey(spot)).toBe(`${match.area}:${match.spot_id}`)
    }
  })

  it('finds a porto_cristo known spot only in porto_cristo', () => {
    const base = knownSpots[0]
    const porto: KnownSpot = { ...base, id: 'porto-test', matched_pipeline_spot: { ...base.matched_pipeline_spot!, area: 'porto_cristo', spot_id: 100215 } }
    const list = [...knownSpots, porto]
    expect(findKnownSpot('porto_cristo', 100215, list)?.id).toBe('porto-test')
    expect(findKnownSpot('east_coast', 100215, list)).toBeUndefined()
    expect(findKnownSpot('east_coast', 13, list)?.id).toBe('cala-varques-main-ledge')
  })

  it('finds Cala Varques only for east_coast spot 13', () => {
    expect(findKnownSpot('east_coast', 13)?.id).toBe('cala-varques-main-ledge')
    expect(findKnownSpot('porto_cristo', 13)).toBeUndefined()
    expect(findKnownSpot('east_coast', null)).toBeUndefined()
    expect(findKnownSpot(undefined, 13)).toBeUndefined()
  })

  it('no porto_cristo source_id (100001 and up) shows an east_coast card', () => {
    for (const spot of knownSpots) {
      const id = spot.matched_pipeline_spot?.spot_id
      if (id != null) {
        expect(findKnownSpot('porto_cristo', id)).toBeUndefined()
        expect(findKnownSpot('porto_cristo', id + 100000)).toBeUndefined()
      }
    }
  })
})
