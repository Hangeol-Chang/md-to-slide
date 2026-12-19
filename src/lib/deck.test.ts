import { EditorState } from '@codemirror/state'
import { describe, expect, it, vi } from 'vitest'
import { contentPos, pageLines, pageStyle, parseDeck, slideAt, themeChanges, type Palette } from './deck'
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

  it('reads the sample deck with every page style applied', () => {
    const deck = parseDeck(SAMPLE)
    expect(deck.warnings).toEqual([])
    expect(deck.slides).toHaveLength(10)
    const styled = deck.slides.map((slide) => Object.keys(pageStyle(slide)).join())
    expect(styled.filter(Boolean)).toEqual(['background', 'align,color', 'background', 'columns', 'animation'])
  })
})

describe('cursor line to slide', () => {
  const at = (source: string) => {
    const { starts } = parseDeck(source)
    return source.split('\n').map((_, i) => slideAt(starts, i + 1))
  }

  it('gives frontmatter to slide 1 and a separator to the slide above', () => {
    expect(at('---\ntitle: t\n---\na\n---\nb')).toEqual([0, 0, 0, 0, 0, 1])
  })

  it('ignores --- inside a code block', () => {
    expect(at('a\n---\n```\n---\n```\nb')).toEqual([0, 0, 1, 1, 1, 1])
  })

  it('counts from the first real slide when the deck opens with ---', () => {
    expect(at('---\n# a\n---\nb')).toEqual([0, 0, 0, 1])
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
      expect(deck.slides).toEqual([first, 'b'])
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
    expect(parseDeck('---\n---\nx')).toEqual({ meta: {}, warnings: [], slides: ['x'], starts: [3] })
  })
})

describe('page style comment', () => {
  it('reads the comment that opens a slide, gradients with nested commas included', () => {
    const background = 'linear-gradient(135deg, rgb(0, 0, 0), #335)'
    expect(pageStyle(`\n<!-- background: ${background}, color: #00ccff, align: left, animation: float -->\n# a`)).toEqual({
      background,
      color: '#00ccff',
      align: 'left',
      animation: 'float',
    })
  })

  it('ignores unsafe values, unknown keys and ordinary comments', () => {
    for (const comment of [
      'background: url(x), memo',
      'background: url(x)',
      'background: linear-gradient(red, url(x))',
      'theme: light',
      'todo',
    ]) {
      expect(pageStyle(`<!-- ${comment} -->`)).toEqual({})
    }
    expect(pageStyle('# a\n<!-- align: left -->')).toEqual({})
    expect(pageStyle('    <!-- align: left -->')).toEqual({})
  })
})

describe('page style comment edges', () => {
  it('does not split inside a comment, but still splits after an unclosed one', () => {
    expect(parseDeck('<!--\nnote\n---\nmore\n-->').slides).toHaveLength(1)
    expect(parseDeck('<!--\n---\nb').slides).toHaveLength(2)
  })

  it('reads wrapped values and survives a broken parenthesis', () => {
    expect(pageStyle('<!-- background: linear-gradient(135deg,\n#111, #335) -->').background).toBeDefined()
    expect(pageStyle('<!-- color: rgb(, align: left -->')).toEqual({ align: 'left' })
    expect(pageStyle('<!-- color: ), background: rgb(1,2,3) -->')).toEqual({ background: 'rgb(1,2,3)' })
  })
})

describe('font', () => {
  it('is read from the frontmatter and from a page comment', () => {
    expect(parseDeck('---\nfont: My.ttf\n---\n').meta).toEqual({ font: 'My.ttf' })
    expect(pageStyle('<!-- font: Other.woff2 -->')).toEqual({ font: 'Other.woff2' })
    expect(pageStyle('<!-- font: Inter_opsz,wght.ttf, align: left -->')).toEqual({
      font: 'Inter_opsz,wght.ttf',
      align: 'left',
    })
  })
})

describe('themeChanges', () => {
  const apply = (source: string, palette: Palette) =>
    EditorState.create({ doc: source })
      .update({ changes: themeChanges(source, palette) })
      .state.doc.toString()

  it('rewrites existing theme and color and nothing else', () => {
    const source = '---\ntitle: t\ntheme: dark\ncolor: "#ff8a1f" # note\n---\n<!-- color: red -->'
    expect(apply(source, 'light')).toBe(source.replace('theme: dark', 'theme: light').replace('#ff8a1f', '#d96500'))
  })

  it('fills empty values so the YAML still reads', () => {
    expect(parseDeck(apply('---\ntheme:\ncolor: # note\n---\n', 'light')).meta).toEqual({
      theme: 'light',
      color: '#d96500',
    })
  })

  it('adds no key', () => {
    expect(themeChanges('# a', 'light')).toEqual([])
    expect(themeChanges('---\ntitle: t\n---\ntheme: dark', 'light')).toEqual([])
  })
})

describe('contentPos', () => {
  const lineBefore = (source: string, slide: number) => source.slice(0, contentPos(source, slide)).split('\n')

  it('lands at the end of the first content line, past blanks and comments', () => {
    const source = 'a\n---\n\n<!-- align: left -->\n<!--\nnote\n-->\n## title\nbody'
    expect(lineBefore(source, 1).at(-1)).toBe('## title')
    expect(lineBefore('---\ntitle: t\n---\n# a', 0).at(-1)).toBe('# a')
  })

  it('uses the first line of an empty slide, inside the document', () => {
    expect(lineBefore('a\n---\n\n---\nb', 1)).toHaveLength(3)
    expect(contentPos('a\n---', 1)).toBe(5)
  })
})

it('reads transition apart from animation, in frontmatter and page comments', () => {
  const deck = parseDeck('---\nanimation: none\ntransition: float\n---\n<!-- transition: none -->\nx')
  expect(deck.meta).toEqual({ animation: 'none', transition: 'float' })
  expect(pageStyle(deck.slides[0])).toEqual({ transition: 'none' })
  expect(parseDeck('---\ntransition: slide\n---\nx').warnings).toHaveLength(1)
})

it('spans a page up to its separator, past a "---" in code, with the frontmatter apart', () => {
  const source = '---\ntitle: T\n---\na\n```\n---\n```\n---\nb'
  const { starts } = parseDeck(source)
  const at = (line: number) => pageLines(starts, source.split('\n').length, line)
  expect(at(2)).toEqual([1, 3])
  expect(at(7)).toEqual([4, 8])
  expect(at(9)).toEqual([9, 9])
})
