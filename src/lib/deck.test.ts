import { describe, expect, it, vi } from 'vitest'
import { parseDeck } from './deck'
import { SAMPLE } from './sample'

const slides = (source: string) => parseDeck(source).slides.map((s) => s.trim())

describe('R1 split', () => {
  it('splits on --- and does not count frontmatter as a slide', () => {
    expect(slides('---\ntitle: t\n---\n# a\n---\nb')).toEqual(['# a', 'b'])
  })

  it('splits under text instead of making a setext heading, with CRLF too', () => {
    expect(slides('a\r\n---\r\nb')).toEqual(['a', 'b'])
  })

  it('keeps --- inside fenced code, including fences opened on a list line', () => {
    expect(slides('```\n---\n```\n---\nb')).toEqual(['```\n---\n```', 'b'])
    expect(slides('~~~~\n~~~\n---\n~~~~')).toHaveLength(1)
    expect(slides('- ```\n  x\n  ```\n\n---\nb')).toHaveLength(2)
  })

  it('splits the sample deck into four slides', () => {
    expect(slides(SAMPLE)).toHaveLength(4)
  })
})

describe('R2 frontmatter', () => {
  it('reads every key', () => {
    const deck = parseDeck('---\ntitle: T\ntheme: light\nalign: left\nanimation: float\ncolor: "#00ff00"\n---\nx')
    expect(deck.meta).toEqual({ title: 'T', theme: 'light', align: 'left', animation: 'float', color: '#00ff00' })
    expect(deck.warnings).toEqual([])
  })

  it('falls back with a warning on bad YAML', () => {
    const deck = parseDeck('---\ntitle: [\n---\nx')
    expect(deck.meta).toEqual({})
    expect(deck.warnings).toHaveLength(1)
    expect(deck.slides).toEqual(['x'])
  })

  it('drops only the bad value', () => {
    const deck = parseDeck('---\ntheme: pink\nalign: right\ncolor: "red; x: url(a)"\n---\n')
    expect(deck.meta).toEqual({ align: 'right' })
    expect(deck.warnings).toHaveLength(2)
  })

  it('splits a leading "---" block that has no key line', () => {
    for (const first of ['# Title', 'plain text']) {
      const deck = parseDeck(`---\n${first}\n---\nb`)
      expect(deck.slides).toEqual(['', first, 'b'])
      expect(deck.warnings).toEqual([])
    }
  })

  it('warns about a colour the browser rejects', () => {
    vi.stubGlobal('CSS', { supports: (_: string, value: string) => value === 'orange' })
    try {
      expect(parseDeck('---\ncolor: oragne\n---\n').warnings).toHaveLength(1)
      expect(parseDeck('---\ncolor: rgb(1)\n---\n').meta).toEqual({})
      expect(parseDeck('---\ncolor: orange\n---\n').meta).toEqual({ color: 'orange' })
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('accepts empty frontmatter', () => {
    expect(parseDeck('---\n---\nx')).toEqual({ meta: {}, warnings: [], slides: ['x'] })
  })
})
