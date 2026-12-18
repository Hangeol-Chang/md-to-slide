import { expect, it } from 'vitest'
import { back, forward } from './present'

it('reveals each item, then moves to the next slide and back', () => {
  expect(forward({ slide: 0, step: 0 }, 2, 2)).toEqual({ slide: 0, step: 1 })
  expect(forward({ slide: 0, step: 2 }, 2, 2)).toEqual({ slide: 1, step: 0 })
  expect(forward({ slide: 1, step: 0 }, 0, 2)).toEqual({ slide: 1, step: 0 })
  expect(back({ slide: 1, step: 0 }, 0)).toEqual({ slide: 0, step: Infinity })
  expect(back({ slide: 0, step: Infinity }, 2)).toEqual({ slide: 0, step: 1 })
  expect(back({ slide: 0, step: 0 }, 2)).toEqual({ slide: 0, step: 0 })
})
