import type { Nodes, Parents, Root } from 'mdast'
import { isColor, parsePairs } from './deck'

const LENGTH = /^(\d*\.)?\d+(px|em|rem|%|vw|vh)?$/

/** Allowlisted key to CSS declarations (or the reveal flag). Returns nothing for an unsafe value. */
const RULES: Record<string, (v: string) => Record<string, string> | undefined> = {
  width: (v) => (LENGTH.test(v) ? { width: v } : undefined),
  color: (v) => (isColor(v) ? { color: v } : undefined),
  background: (v) => (isColor(v) ? { background: v } : undefined),
  'font-size': (v) => (LENGTH.test(v) ? { 'font-size': v } : undefined),
  'font-weight': (v) => (/^([1-9]00|normal|bold|bolder|lighter)$/.test(v) ? { 'font-weight': v } : undefined),
  align: (v) =>
    ['left', 'center', 'right'].includes(v)
      ? {
          'text-align': v,
          'margin-left': v === 'left' ? '0' : 'auto',
          'margin-right': v === 'right' ? '0' : 'auto',
        }
      : undefined,
  animation: (v) => (v === 'float' || v === 'none' ? { animation: v } : undefined),
  // Images only; "auto" is what a browser does anyway.
  playmode: (v) => (v === 'once' ? { playmode: v } : undefined),
}

function apply(node: Nodes, pairs: [string, string][]) {
  const data = (node.data ??= {}) as { hProperties?: Record<string, string> }
  const props = (data.hProperties ??= {})
  for (const [key, value] of pairs) {
    const css = Object.hasOwn(RULES, key) ? RULES[key](value) : undefined
    if (!css) continue
    if (css.animation) {
      props['data-anim'] = css.animation
      continue
    }
    if (css.playmode) {
      if (node.type === 'image') props['data-playmode'] = css.playmode
      continue
    }
    if (node.type === 'image' && key === 'align') css.display = 'block'
    const declarations = Object.entries(css).map(([k, v]) => `${k}: ${v};`)
    props.style = (props.style ?? '') + declarations.join('')
  }
}

// Only text nodes are searched, so braces in code stay literal.
function strip(block: Parents, target: Nodes, endsLine = true) {
  const children = block.children as Nodes[]
  children.forEach((child, i) => {
    const next = children[i + 1]
    const endsBlock = next ? next.type === 'break' : endsLine
    if (child.type !== 'text') {
      const wraps = next?.type === 'text' && next.value.startsWith('\n')
      if ('children' in child) strip(child, target, endsBlock || wraps)
      return
    }
    const previous = children[i - 1]
    if (previous?.type === 'image') {
      const match = /^[ \t]*\{([^{}\n]*)\}/.exec(child.value)
      const pairs = match && parsePairs(match[1])
      if (match && pairs) {
        apply(previous, pairs)
        child.value = child.value.slice(match[0].length)
      }
    }
    const lines = child.value.split('\n')
    child.value = lines
      .map((line, n) => {
        if (n === lines.length - 1 && !endsBlock) return line
        const match = /[ \t]*\{([^{}]*)\}[ \t]*$/.exec(line)
        const pairs = match && parsePairs(match[1])
        if (!match || !pairs) return line
        apply(target, pairs)
        return line.slice(0, match.index)
      })
      .join('\n')
  })
}

function walk(node: Nodes, parent?: Parents) {
  if (node.type === 'heading') strip(node, node)
  else if (node.type === 'paragraph') {
    strip(node, parent?.type === 'listItem' && parent.children[0] === node ? parent : node)
  } else if (node.type === 'tableRow') {
    for (const cell of node.children) strip(cell, node)
  } else if ('children' in node) {
    for (const child of node.children) walk(child, node)
  }
}

/** Remark plugin for a trailing "{key: value}" on a line. */
export const remarkLineStyle = () => (tree: Root) => walk(tree)

/**
 * Remark plugin: marks headings below the level of the slide's first one (data-sub, revealed in a
 * presentation) and the last line of a title that opens the slide (data-title-end, gets the bar).
 * Must run after remarkHideComments, so a page comment does not hide the opening heading.
 */
export const remarkTitle = () => (tree: Root) => {
  const mark = (node: Nodes, name: string) => {
    const data = (node.data ??= {}) as { hProperties?: Record<string, string> }
    ;(data.hProperties ??= {})[name] = ''
  }
  let top: number | undefined
  const visit = (node: Nodes) => {
    if (node.type === 'heading') {
      top ??= node.depth
      if (node.depth > top) mark(node, 'data-sub')
    } else if ('children' in node) node.children.forEach(visit)
  }
  visit(tree)
  const [first] = tree.children
  if (first?.type !== 'heading') return
  let end = 0
  for (let next = tree.children[1]; next?.type === 'heading' && next.depth === first.depth; next = tree.children[end + 1]) end++
  mark(tree.children[end], 'data-title-end')
}

const COLUMN = /^<!--\s*column\s*-->$/

/**
 * Remark plugin: content after each of the first two "<!-- column -->" lines becomes a column.
 * Must run before remarkHideComments, which removes the markers (and any third one).
 */
export const remarkColumns = () => (tree: Root) => {
  const [left, right] = tree.children.flatMap((node, i) =>
    node.type === 'html' && COLUMN.test(node.value.trim()) ? [i] : [],
  )
  if (right === undefined) return
  const div = (className: string, children: Root['children']) =>
    // mdast has no plain container, so a blockquote is renamed to a div.
    ({ type: 'blockquote', data: { hName: 'div', hProperties: { className: [className] } }, children }) as Root['children'][number]
  const columns = [tree.children.slice(left + 1, right), tree.children.slice(right + 1)]
  tree.children.splice(left, Infinity, div('columns', columns.map((nodes) => div('column', nodes))))
}

function dropComments(node: Nodes) {
  if (!('children' in node)) return
  node.children = (node.children as Nodes[]).filter((child) => {
    if (child.type !== 'html') {
      dropComments(child)
      return true
    }
    child.value = child.value.replace(/<!--[\s\S]*?-->/g, '')
    return child.value.trim() !== ''
  }) as typeof node.children
}

/** Remark plugin: HTML comments hold page styles and notes, so they are never shown. */
export const remarkHideComments = () => (tree: Root) => dropComments(tree)
