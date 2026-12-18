import type { Nodes } from 'mdast'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { parse as parseYaml } from 'yaml'

/** A new palette is a name here plus a block in styles/palettes.css. */
export const PALETTES = ['dark', 'light'] as const
export type Palette = (typeof PALETTES)[number]

export interface Meta {
  title?: string
  theme?: Palette
  align?: 'left' | 'center' | 'right'
  animation?: 'none' | 'float'
  color?: string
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

const CHECKS: Record<keyof Meta, (value: string) => boolean> = {
  title: () => true,
  theme: (v) => (PALETTES as readonly string[]).includes(v),
  align: (v) => ['left', 'center', 'right'].includes(v),
  animation: (v) => ['none', 'float'].includes(v),
  color: isColor,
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

/** 1-based line numbers covered by code blocks, as the markdown parser sees them. */
function codeLines(markdown: string): Set<number> {
  const lines = new Set<number>()
  const visit = (node: Nodes) => {
    if (node.type === 'code' && node.position) {
      for (let i = node.position.start.line; i <= node.position.end.line; i++) lines.add(i)
    }
    if ('children' in node) node.children.forEach(visit)
  }
  visit(unified().use(remarkParse).parse(markdown))
  return lines
}

export function parseDeck(source: string): Deck {
  let body = source.replace(/\r\n?/g, '\n')
  let meta: Meta = {}
  const warnings: string[] = []
  let offset = 0 // source lines taken by frontmatter

  const front = /^---[ \t]*\n(?:([\s\S]*?)\n)??---[ \t]*(?:\n|$)/.exec(body)
  // "---", "# Title", "---" is two separators, not frontmatter.
  if (front && (!front[1]?.trim() || /^[\p{L}\p{N}_-]+[ \t]*:(?!\/\/)/mu.test(front[1]))) {
    meta = readMeta(front[1] ?? '', warnings)
    body = body.slice(front[0].length)
    offset = front[0].split('\n').length - 1
  }

  // Split before rendering, so "text\n---" is never a setext heading.
  const inCode = codeLines(body)
  const slides: string[][] = [[]]
  const starts = [offset + 1]
  body.split('\n').forEach((line, i) => {
    if (/^---[ \t]*$/.test(line) && !inCode.has(i + 1)) {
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
