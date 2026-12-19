import { afterEach, expect, it, vi } from 'vitest'
import { onceBlob, playOnce } from './gif'

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0))
const header = [...ascii('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255]
const loop = [0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, 0, 0, 0]
const control = [0x21, 0xf9, 4, 0, 10, 0, 0, 0]
const image = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0]
const gif = (...blocks: number[][]) => new Uint8Array([...header, ...blocks.flat(), 0x3b])

afterEach(() => vi.unstubAllGlobals())

it('drops only the loop extension and leaves the input alone', () => {
  const input = gif(loop, control, image, control, image)
  const copy = input.slice()
  expect(playOnce(input)).toEqual(gif(control, image, control, image))
  expect(input).toEqual(copy)
})

it('keeps a GIF that does not loop', () => {
  expect(playOnce(gif(control, image))).toEqual(gif(control, image))
})

it('refuses other formats', () => {
  expect(playOnce(new Uint8Array([0x89, ...ascii('PNG')]))).toBeUndefined()
})

it('gives nothing for a GIF it cannot read, and tries again later', async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new TypeError('CORS')).mockResolvedValueOnce(new Response(gif(loop, image)))
  vi.stubGlobal('fetch', fetch)
  expect(await onceBlob('https://example.com/a.gif')).toBeUndefined()
  expect((await onceBlob('https://example.com/a.gif'))!.size).toBe(gif(image).length)
})
