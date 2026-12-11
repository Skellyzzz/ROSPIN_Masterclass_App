import { describe, expect, it } from 'vitest'
import { findKnownSpot, knownSpotKey, knownSpots } from '../src/data/knownSpots'

describe('known spots match app spots by area + source_id', () => {
  it('every matched known spot belongs to east_coast', () => {
    for (const spot of knownSpots) {
      if (spot.matched_pipeline_spot) expect(knownSpotKey(spot)).toBe(`east_coast:${spot.matched_pipeline_spot.spot_id}`)
    }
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
