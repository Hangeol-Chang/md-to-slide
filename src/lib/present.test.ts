import { expect, it } from 'vitest'
import { back, counters, enterFullscreen, forward, wheelGate } from './present'

it('reveals each item, then moves to the next slide and back', () => {
  expect(forward({ slide: 0, step: 0 }, 2, 2)).toEqual({ slide: 0, step: 1 })
  expect(forward({ slide: 0, step: 2 }, 2, 2)).toEqual({ slide: 1, step: 0 })
  expect(forward({ slide: 1, step: 0 }, 0, 2)).toEqual({ slide: 1, step: 0 })
  expect(back({ slide: 1, step: 0 }, 0)).toEqual({ slide: 0, step: Infinity })
  expect(back({ slide: 0, step: Infinity }, 2)).toEqual({ slide: 0, step: 1 })
  expect(back({ slide: 0, step: 0 }, 2)).toEqual({ slide: 0, step: 0 })
})

it('counts revealed animations and pages', () => {
  expect(counters({ slide: 1, step: 1 }, 3, 5)).toEqual(['1/3', '2/5'])
  expect(counters({ slide: 0, step: Infinity }, 3, 5)).toEqual(['3/3', '1/5'])
  expect(counters({ slide: 0, step: 0 }, 0, 5)).toEqual(['0/0', '1/5'])
})

it('stays put at both ends', () => {
  expect(back({ slide: 0, step: 0 }, 2)).toEqual({ slide: 0, step: 0 })
  expect(forward({ slide: 1, step: 2 }, 2, 2)).toEqual({ slide: 1, step: 2 })
})

it('lets one wheel event through per gesture', () => {
  const gate = wheelGate()
  expect([gate(100, 0), gate(80, 150), gate(5, 300), gate(100, 600), gate(-100, 650)]).toEqual([true, false, false, true, true])
})

it('swallows a refused fullscreen request', async () => {
  await expect(enterFullscreen({ requestFullscreen: () => Promise.reject(new TypeError('blocked')) })).resolves.toBeUndefined()
})
