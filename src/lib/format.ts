import { isolateHistory } from '@codemirror/commands'
import { EditorSelection, type EditorState, type SelectionRange, type TransactionSpec } from '@codemirror/state'
import type { KeyBinding } from '@codemirror/view'
import type { Nodes } from 'mdast'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import { parsePairs, structuralLines } from './deck'

const MARKS = '*~`'
// List, task, heading and quote markers that open a line.
const PREFIX = /^\s*(?:(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|#{1,6}\s+|>\s*)*/
// A line style such as "{color: red}" must stay at the end of its line.
const SUFFIX = /\s*\{([^{}]*)\}\s*$/
const LINK = /(?<!!)\[((?:[^[\]]|\[[^[\]]*\])*)\]\(((?:[^()]|\([^()]*\))*)\)/g
const NODES: Record<string, string> = { '**': 'strong', '*': 'emphasis', '~~': 'delete', '`': 'inlineCode' }
const parser = unified().use(remarkParse).use(remarkGfm)

interface Span {
  from: number
  to: number
}

/** The part of each selected line that can take marks. */
function segments(state: EditorState, range: SelectionRange): Span[] {
  const spans: Span[] = []
  const first = state.doc.lineAt(range.from).number
  const last = state.doc.lineAt(range.to).number
  const skip = first === last ? undefined : structuralLines(state.doc.toString())
  for (let n = first; n <= last; n++) {
    if (skip?.has(n)) continue
    const line = state.doc.line(n)
    let from = Math.max(range.from, line.from + PREFIX.exec(line.text)![0].length)
    const suffix = SUFFIX.exec(line.text)
    let to = Math.min(range.to, suffix && parsePairs(suffix[1]) ? line.from + suffix.index : line.to)
    while (from < to && /\s/.test(state.sliceDoc(from, from + 1))) from++
    while (to > from && /\s/.test(state.sliceDoc(to - 1, to))) to--
    if (from < to) spans.push({ from, to })
  }
  return spans
}

/** The mark characters around "span", including any selected with it: "left" ~ from..to ~ "right". */
function runs(state: EditorState, { from, to }: Span) {
  const isMark = (at: number) => at >= 0 && at < state.doc.length && MARKS.includes(state.sliceDoc(at, at + 1))
  while (from < to && isMark(from)) from++
  while (to > from && isMark(to - 1)) to--
  let a = from
  let b = to
  while (isMark(a - 1)) a--
  while (isMark(b)) b++
  return { a, from, to, b }
}

/** Offsets of "char" in a run of marks. */
const offsets = (state: EditorState, from: number, to: number, char: string) =>
  [...state.sliceDoc(from, to)].flatMap((c, i) => (c === char ? [from + i] : []))

function has(state: EditorState, span: Span, mark: string) {
  const { a, from, to, b } = runs(state, span)
  const count = Math.min(offsets(state, a, from, mark[0]).length, offsets(state, to, b, mark[0]).length)
  // "**" is bold only; "*" and "***" hold italic.
  return mark === '*' ? count % 2 === 1 : count >= mark.length
}

function removal(state: EditorState, span: Span, mark: string) {
  const { a, from, to, b } = runs(state, span)
  return [offsets(state, a, from, mark[0]), offsets(state, to, b, mark[0])].flatMap((at) =>
    at.slice(0, mark.length).map((pos) => ({ from: pos, to: pos + 1 })),
  )
}

function addition(state: EditorState, span: Span, mark: string) {
  const { a, from, to, b } = runs(state, span)
  // Outside other marks, except backticks: nothing inside code is formatted.
  const [start, end] = mark === '`' ? [from, to] : [a, b]
  return [
    { from: start, insert: mark },
    { from: end, insert: mark },
  ]
}

/** This format's spans, as the markdown reads, with the length of their marks. */
function formatted(state: EditorState, mark: string) {
  const found: (Span & { size: number })[] = []
  const visit = (node: Nodes) => {
    if (node.type === NODES[mark]) {
      const from = node.position!.start.offset!
      const to = node.position!.end.offset!
      // Code and strikethrough may use a longer or shorter run than the shortcut writes.
      const run = mark === '`' || mark === '~~' ? /^(`+|~+)/.exec(state.sliceDoc(from, to)) : null
      found.push({ from, to, size: run?.[0].length ?? mark.length })
    }
    if ('children' in node) node.children.forEach(visit)
  }
  // The whole document: a line on its own reads as code when it is indented.
  visit(parser.parse(state.doc.toString()))
  return found
}

const unwrap = ({ from, to, size }: Span & { size: number }) => [
  { from, to: from + size },
  { from: to - size, to },
]

/** Whether "span" has the format, and the changes that flip it. */
function flip(state: EditorState, span: Span, mark: string, nodes: ReturnType<typeof formatted>) {
  const { a, from, to, b } = runs(state, span)
  const touching = nodes.filter((node) => node.from < to && from < node.to)
  const covering = touching.find((node) => node.from <= from && to <= node.to)
  // First, as the tree knows the real marks, such as a double backtick.
  if (covering) return { on: true, changes: unwrap(covering) }
  // Only now: "**a** and **b**" has marks at both ends but is two spans, not one.
  if (!touching.length) {
    const on = has(state, span, mark)
    return { on, changes: on ? removal(state, span, mark) : addition(state, span, mark) }
  }
  // Merge the spans inside the selection into one.
  return {
    on: false,
    changes: [
      ...touching.flatMap(unwrap),
      { from: Math.min(a, ...touching.map((node) => node.from)), insert: mark },
      { from: Math.max(b, ...touching.map((node) => node.to)), insert: mark },
    ],
  }
}

export function toggleMark(state: EditorState, mark: string): TransactionSpec {
  const nodes = formatted(state, mark)
  return state.changeByRange((range) => {
    if (range.empty) {
      const at = range.from
      const { a, b } = runs(state, range)
      if (has(state, range, mark)) {
        const changes = state.changes(removal(state, range, mark))
        return { changes, range: EditorSelection.cursor(changes.mapPos(at)) }
      }
      // Backticks always go at the cursor: nothing inside code is formatted.
      if (a === b || mark === '`') {
        return { changes: { from: at, insert: mark + mark }, range: EditorSelection.cursor(at + mark.length) }
      }
      const changes = state.changes(addition(state, range, mark))
      return { changes, range: EditorSelection.cursor(changes.mapPos(at, a === at ? 1 : -1)) }
    }
    const spans = segments(state, range)
    if (!spans.length) return { range }
    const flips = spans.map((span) => flip(state, span, mark, nodes))
    const off = flips.every(({ on }) => on)
    const changes = state.changes(flips.filter(({ on }) => on === off).flatMap((edit) => edit.changes))
    const inner = (span: Span) => runs(state, span)
    return {
      changes,
      range: EditorSelection.range(
        changes.mapPos(inner(spans[0]).from, 1),
        changes.mapPos(inner(spans.at(-1)!).to, -1),
      ),
    }
  })
}

/** The link on the line of "span" that the span touches. */
function linkAt(state: EditorState, { from, to }: Span) {
  const line = state.doc.lineAt(from)
  for (const match of line.text.matchAll(LINK)) {
    const start = line.from + match.index
    const end = start + match[0].length
    const empty = from === to
    if (empty ? start < from && from < end : start < to && from < end) {
      return { start, end, text: match[1], url: match[2] }
    }
  }
}

export function toggleLink(state: EditorState): TransactionSpec {
  return state.changeByRange((range) => {
    const spans = range.empty ? [range] : segments(state, range)
    if (!spans.length) return { range }
    const links = spans.map((span) => linkAt(state, span))
    const unlink = (link: NonNullable<ReturnType<typeof linkAt>>) => ({ from: link.start, to: link.end, insert: link.text })

    if (range.empty) {
      const [link] = links
      const at = range.from
      if (!link) return { changes: { from: at, insert: '[]()' }, range: EditorSelection.cursor(at + 1) }
      const urlAt = link.start + link.text.length + 3
      // Only where Ctrl+K left the cursor; elsewhere in a link nothing changes.
      if (link.url || !(at === urlAt || (!link.text && at === link.start + 1))) return { range }
      return { changes: unlink(link), range: EditorSelection.cursor(link.start + link.text.length) }
    }

    // The whole link, or all of its text.
    const whole = spans.every((span, i) => {
      const link = links[i]
      if (!link) return false
      const text = link.start + 1
      return (
        (span.from === link.start && span.to === link.end) ||
        (span.from === text && span.to === text + link.text.length)
      )
    })
    if (whole) {
      const changes = state.changes(links.map((link) => unlink(link!)))
      return {
        changes,
        range: EditorSelection.range(changes.mapPos(links[0]!.start, -1), changes.mapPos(links.at(-1)!.end, 1)),
      }
    }
    // A selection that cuts into a link would nest one link in another.
    const plain = spans.filter((_, i) => !links[i])
    if (!plain.length) return { range }
    const changes = state.changes(
      plain.flatMap(({ from, to }) => [
        { from, insert: '[' },
        { from: to, insert: ']()' },
      ]),
    )
    // Inside the first "()".
    return { changes, range: EditorSelection.cursor(changes.mapPos(plain[0].to, 1) - 1) }
  })
}

const command = (key: string, spec: (state: EditorState) => TransactionSpec): KeyBinding => ({
  key,
  preventDefault: true,
  run: (view) => {
    view.dispatch(spec(view.state), { annotations: isolateHistory.of('full'), userEvent: 'input', scrollIntoView: true })
    return true
  },
})

export const formatKeymap: KeyBinding[] = [
  command('Mod-b', (state) => toggleMark(state, '**')),
  command('Mod-i', (state) => toggleMark(state, '*')),
  command('Mod-Shift-x', (state) => toggleMark(state, '~~')),
  command('Mod-e', (state) => toggleMark(state, '`')),
  command('Mod-k', toggleLink),
]
