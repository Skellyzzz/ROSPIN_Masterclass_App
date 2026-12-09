import { expect, it } from 'vitest'
import { recommend } from '../src/services/dashboard'
import type { Spot } from '../src/types/dashboard'

const spot = (id: number, safety: Spot['safety'], difficulty: number, heightM: number): Spot =>
    ({ id, safety, difficulty, heightM, location: [0, 0], name: null, imageUrl: null })
const spots = [spot(1, 'caution', 2, 5), spot(2, 'promising', 3, 9), spot(3, 'unsafe', 1, 3), spot(4, 'promising', 1, 4), spot(5, 'promising', 5, 20)]

it('keeps every spot, in order, without preferences', () => {
    expect(recommend(spots, null)).toBe(spots)
    expect(recommend(spots, { level: null, max_height_m: null, max_walk_m: 500 })).toBe(spots) // walking: no data to filter on
})

it('limits difficulty by level, never recommends unsafe spots, and puts the safest first', () => {
    expect(recommend(spots, { level: 'beginner', max_height_m: null, max_walk_m: null }).map((s) => s.id)).toEqual([4, 1])
    expect(recommend(spots, { level: 'intermediate', max_height_m: null, max_walk_m: null }).map((s) => s.id)).toEqual([4, 2, 1])
    expect(recommend(spots, { level: 'advanced', max_height_m: null, max_walk_m: null }).map((s) => s.id)).toEqual([4, 2, 5, 1])
})

it('limits the height', () => {
    expect(recommend(spots, { level: null, max_height_m: 5, max_walk_m: null }).map((s) => s.id)).toEqual([4, 1])
})
