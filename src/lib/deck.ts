import type { Nodes } from 'mdast'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { isMap, isScalar, parse as parseYaml, parseDocument } from 'yaml'

/** A new palette is a name here, an accent below and a block in styles/palettes.css. */
export const PALETTES = ['dark', 'light'] as const
export type Palette = (typeof PALETTES)[number]
/** Each palette's --accent in styles/palettes.css. */
export const ACCENTS: Record<Palette, string> = { dark: '#ff8a1f', light: '#d96500' }

export interface Meta {
  title?: string
  theme?: Palette
  align?: 'left' | 'center' | 'right'
  animation?: 'none' | 'float'
  /** How a page enters the presentation. */
  transition?: 'none' | 'float'
  color?: string
  /** A file name in docs/fonts/. */
  font?: string
}

export interface Deck {
  meta: Meta
  warnings: string[]
  slides: string[]
  /** 1-based source line where each slide's text begins. */
  starts: number[]
}

const COLOR = /^(#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|[a-z]+|(rgb|hsl)a?\([\d\s.,%/]+\))$/i
// The regex keeps url() and ";" out; CSS.supports (absent in tests) rejects typos like "oragne".
export const isColor = (value: string) =>
  COLOR.test(value) && (typeof CSS === 'undefined' || CSS.supports('color', value))

const GRADIENT = /^(repeating-)?(linear|radial|conic)-gradient\([\w\s.,%#()+*/-]+\)$/i
const isBackground = (value: string) =>
  isColor(value) ||
  (GRADIENT.test(value) && !/url\s*\(/i.test(value) && (typeof CSS === 'undefined' || CSS.supports('background', value)))

/** "a: 1, b: rgb(0,0,0)" to pairs, or undefined when any part is not "key: value". */
export function parsePairs(body: string): [string, string][] | undefined {
  let parts = ['']
  let depth = 0
  for (const char of body) {
    if (char === '(') depth++
    else if (char === ')' && depth) depth--
    if (char === ',' && !depth) parts.push('')
    else parts[parts.length - 1] += char
  }
  // An unclosed "(" must not swallow the pairs after it.
  if (depth) parts = body.split(',')
  const pairs: [string, string][] = []
  for (const part of parts) {
    const match = /^\s*([a-z][a-z-]*)\s*:\s*(\S.*?)\s*$/is.exec(part)
    if (!match) {
      // Font file names may hold commas, as in "Inter_opsz,wght.ttf".
      const last = pairs.at(-1)
      if (last?.[0] !== 'font') return
      last[1] += `,${part.trimEnd()}`
      continue
    }
    pairs.push([match[1].toLowerCase(), match[2]])
  }
  return pairs
}

const CHECKS: Record<keyof Meta, (value: string) => boolean> = {
  title: () => true,
  theme: (v) => (PALETTES as readonly string[]).includes(v),
  align: (v) => ['left', 'center', 'right'].includes(v),
  animation: (v) => ['none', 'float'].includes(v),
  transition: (v) => ['none', 'float'].includes(v),
  color: isColor,
  font: () => true, // loading it is the check
}

function readMeta(yaml: string, warnings: string[]): Meta {
  let data: unknown
  try {
    data = parseYaml(yaml)
  } catch {
    warnings.push('frontmatter를 읽을 수 없어 기본값을 사용합니다.')
    return {}
  }
  if (data == null) return {}
  if (typeof data !== 'object' || Array.isArray(data)) {
    warnings.push('frontmatter는 "키: 값" 형식이어야 합니다. 기본값을 사용합니다.')
    return {}
  }
  const meta: Record<string, string> = {}
  for (const [key, raw] of Object.entries(data)) {
    if (!Object.hasOwn(CHECKS, key)) continue
    const value = typeof raw === 'string' || typeof raw === 'number' ? String(raw) : ''
    if (value && CHECKS[key as keyof Meta](value)) meta[key] = value
    else warnings.push(`frontmatter의 ${key} 값이 잘못되어 기본값을 사용합니다.`)
  }
  return meta as Meta
}

export type PageStyle = Pick<Meta, 'align' | 'animation' | 'transition' | 'color' | 'font'> & { background?: string; columns?: string; valign?: 'top' | 'center' | 'bottom' }

const PAGE_CHECKS: Record<keyof PageStyle, (value: string) => boolean> = {
  align: CHECKS.align,
  animation: CHECKS.animation,
  transition: CHECKS.transition,
  color: CHECKS.color,
  font: CHECKS.font,
  background: isBackground,
  columns: (v) => /^[1-9]\d*\s*:\s*[1-9]\d*$/.test(v),
  valign: (v) => ['top', 'center', 'bottom'].includes(v),
}

/** Styles from a "<!-- key: value -->" comment that opens a slide. Four spaces of indent would be code. */
export function pageStyle(slide: string): PageStyle {
  const comment = /^(?:[ \t]*\n)* {0,3}<!--([\s\S]*?)-->/.exec(slide)
  const style: Record<string, string> = {}
  for (const [key, value] of (comment && parsePairs(comment[1])) || []) {
    if (Object.hasOwn(PAGE_CHECKS, key) && PAGE_CHECKS[key as keyof PageStyle](value)) style[key] = value
  }
  return style as PageStyle
}

/** 1-based line numbers of code blocks and closed comments, where "---" does not split. */
function unsplittable(markdown: string): Set<number> {
  const lines = new Set<number>()
  const visit = (node: Nodes) => {
    if ((node.type === 'code' || (node.type === 'html' && /^<!--[\s\S]*-->/.test(node.value))) && node.position) {
      for (let i = node.position.start.line; i <= node.position.end.line; i++) lines.add(i)
    }
    if ('children' in node) node.children.forEach(visit)
  }
  visit(unified().use(remarkParse).parse(markdown))
  return lines
}

/** The frontmatter block that opens "body" (LF line ends), or null. */
function frontmatter(body: string) {
  const front = /^---[ \t]*\n(?:([\s\S]*?)\n)??---[ \t]*(?:\n|$)/.exec(body)
  // "---", "# Title", "---" is two separators, not frontmatter.
  return front && (!front[1]?.trim() || /^[\p{L}\p{N}_-]+[ \t]*:(?!\/\/)/mu.test(front[1])) ? front : null
}

/** 1-based lines that take no format marks when a selection covers several. "source" has LF line ends. */
export function structuralLines(source: string): Set<number> {
  const lines = unsplittable(source)
  const front = frontmatter(source)?.[0].trimEnd().split('\n').length ?? 0
  source.split('\n').forEach((line, i) => {
    // Frontmatter, separators and table rows.
    if (i < front || /^\s*(\||[-:| ]*---[-:| \t]*$)/.test(line)) lines.add(i + 1)
  })
  return lines
}

export function parseDeck(source: string): Deck {
  let body = source.replace(/\r\n?/g, '\n')
  let meta: Meta = {}
  const warnings: string[] = []
  let offset = 0 // source lines taken by frontmatter

  const front = frontmatter(body)
  if (front) {
    meta = readMeta(front[1] ?? '', warnings)
    body = body.slice(front[0].length)
    offset = front[0].split('\n').length - 1
  }

  // Split before rendering, so "text\n---" is never a setext heading.
  const kept = unsplittable(body)
  const slides: string[][] = [[]]
  const starts = [offset + 1]
  body.split('\n').forEach((line, i) => {
    if (/^---[ \t]*$/.test(line) && !kept.has(i + 1)) {
      slides.push([])
      starts.push(offset + i + 2)
    } else slides[slides.length - 1].push(line)
  })
  // A deck that opens with "---" has no slide before it.
  if (slides.length > 1 && body.startsWith('---') && !slides[0].join('').trim()) {
    slides.shift()
    starts.shift()
  }
  return { meta, warnings, slides: slides.map((lines) => lines.join('\n')), starts }
}

/** Lines above the first slide (frontmatter) belong to it; a separator belongs to the slide above. */
export const slideAt = (starts: number[], line: number) => Math.max(0, starts.findLastIndex((start) => start <= line))

/** First and last source line of the cursor's page; above the first slide, of the frontmatter. */
export function pageLines(starts: number[], lines: number, line: number): [number, number] {
  if (line < starts[0]) return [1, starts[0] - 1]
  const slide = slideAt(starts, line)
  return [starts[slide], (starts[slide + 1] ?? lines + 1) - 1]
}

/** Edits that put a design into the frontmatter's existing "theme" and "color". "source" has LF line ends. */
export function themeChanges(source: string, palette: Palette) {
  const front = frontmatter(source)
  if (!front?.[1]) return []
  const doc = parseDocument(front[1])
  const map = doc.contents
  if (doc.errors.length || !isMap(map)) return []
  const base = front[0].indexOf('\n') + 1
  return Object.entries({ theme: palette, color: ACCENTS[palette] }).flatMap(([key, value]) => {
    const node = map.get(key, true)
    if (!isScalar(node) || !node.range) return []
    const from = base + node.range[0]
    // A block scalar's range takes its newline with it.
    const to = from + source.slice(from, base + node.range[1]).trimEnd().length
    const quote = /["']/.exec(source[from])?.[0] ?? (key === 'color' ? '"' : '')
    // "color:" with no value still needs the spaces YAML asks for.
    const before = source[from - 1] === ':' ? ' ' : ''
    const after = source[to] === '#' ? ' ' : ''
    return [{ from, to, insert: `${before}${quote}${value}${quote}${after}` }]
  })
}

/** Where the cursor goes for a slide: the end of its first content line, else of its first line. */
export function contentPos(source: string, slide: number): number {
  const lines = source.split('\n')
  const { slides, starts } = parseDeck(source)
  // Comments become their line breaks, so line numbers stay.
  const text = slides[slide].replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ''))
  const content = text.split('\n').findIndex((line) => line.trim() && !/^---[ \t]*$/.test(line))
  const index = Math.min(starts[slide] - 1 + Math.max(0, content), lines.length - 1)
  return lines.slice(0, index + 1).join('\n').length
}
