import { history, undo } from '@codemirror/commands'
import { EditorSelection, EditorState } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { toggleLink, toggleMark } from './format'

/** "a «b» c" is a selection, "a|b" a cursor. */
function read(marked: string) {
  const doc = marked.replace(/[«»|]/g, '')
  const cursor = marked.indexOf('|')
  const selection =
    cursor >= 0 ? EditorSelection.cursor(cursor) : EditorSelection.range(marked.indexOf('«'), marked.indexOf('»') - 1)
  return EditorState.create({ doc, selection, extensions: history() })
}

function write({ doc, selection }: EditorState) {
  const { from, to, empty } = selection.main
  const text = doc.toString()
  return empty
    ? `${text.slice(0, from)}|${text.slice(from)}`
    : `${text.slice(0, from)}«${text.slice(from, to)}»${text.slice(to)}`
}

const run = (marked: string, mark: string) => {
  const state = read(marked)
  return write(state.update(mark === 'link' ? toggleLink(state) : toggleMark(state, mark)).state)
}

describe('format marks', () => {
  it.each(['**', '*', '~~', '`'])('wraps in %s and unwraps on the second press', (mark) => {
    const once = run('a «word» b', mark)
    expect(once).toBe(`a ${mark}«word»${mark} b`)
    expect(run(once, mark)).toBe('a «word» b')
    expect(run(`«${mark}word${mark}»`, mark)).toBe('«word»')
  })

  it('inserts empty marks and removes them', () => {
    expect(run('a | b', '**')).toBe('a **|** b')
    expect(run('a **|** b', '**')).toBe('a | b')
    expect(run('a `|` b', '`')).toBe('a | b')
  })

  it('adds italic to bold and takes each away alone', () => {
    expect(run('**«word»**', '*')).toBe('***«word»***')
    expect(run('***«word»***', '*')).toBe('**«word»**')
    expect(run('***«word»***', '**')).toBe('*«word»*')
  })

  it('leaves edge spaces, line markers and line styles outside', () => {
    expect(run('«word »', '**')).toBe('**«word»** ')
    expect(run('«- a\n- b»', '**')).toBe('- **«a**\n- **b»**')
    expect(run('- **«a**\n- **b»**', '**')).toBe('- «a\n- b»')
    expect(run('«## a\n\n> b»', '*')).toBe('## *«a*\n\n> *b»*')
    expect(run('«- a {color: red}»', '**')).toBe('- **«a»** {color: red}')
  })

  it('formats only the lines that lack the format', () => {
    expect(run('«**a**\nb»', '**')).toBe('**«a**\n**b»**')
  })
})

describe('existing marks', () => {
  it.each([
    ['**', '«**bold** plain»', '**«bold plain»**'],
    ['**', '«**a** and **b**»', '**«a and b»**'],
    ['**', 'a **b «c** d»', 'a **b «c d»**'],
    ['**', '**two «word»**', 'two «word»'],
    ['**', '__«word»__', '«word»'],
    ['`', '«`a` b»', '`«a b»`'],
    ['`', '**|**', '**`|`**'],
    ['`', '**word**|', '**word**`|`'],
    ['**', '- a\n    - **«two» word** here', '- a\n    - «two» word here'],
    ['**', '**«a\nb»**', '«a\nb»'],
    ['`', '``«a`b»``', '«a`b»'],
    ['**', 'see {"«a»": 1}', 'see {"**«a»**": 1}'],
  ])('%s on %s', (mark, before, after) => {
    expect(run(before, mark)).toBe(after)
  })

  it('leaves structural lines of a multi-line selection alone', () => {
    // Built directly: read() would take a table's "|" for the cursor.
    const bold = (doc: string) => {
      const state = EditorState.create({ doc, selection: EditorSelection.range(0, doc.length) })
      return state.update(toggleMark(state, '**')).state.doc.toString()
    }
    const kept = '---\n<!-- align: left -->\n| x |\n|---|\n```\ny\n```'
    expect(bold(`a\n${kept}\nb`)).toBe(`**a**\n${kept}\n**b**`)
    expect(bold('---\ntitle: t\n---\nb')).toBe('---\ntitle: t\n---\n**b**')
  })
})

describe('link', () => {
  it('handles brackets in the text', () => {
    expect(run('«see [1]»', 'link')).toBe('[see [1]](|)')
    expect(run('[see [1]](|)', 'link')).toBe('see [1]|')
  })

  it('writes a link with the cursor in the address, and undoes itself', () => {
    expect(run('«word»', 'link')).toBe('[word](|)')
    expect(run('[word](|)', 'link')).toBe('word|')
    expect(run('a|', 'link')).toBe('a[|]()')
    expect(run('a[|]()', 'link')).toBe('a|')
  })

  it('unlinks a whole link or its text', () => {
    expect(run('«[t](u)»', 'link')).toBe('«t»')
    expect(run('[«t»](u)', 'link')).toBe('«t»')
  })

  it('does nothing elsewhere in a link', () => {
    expect(run('[t|ext](u)', 'link')).toBe('[t|ext](u)')
    expect(run('a «[t](u») b', 'link')).toBe('a «[t](u») b')
  })
})

it('one undo restores the text', () => {
  let state = read('«word»')
  const dispatch = (tr: { state: EditorState }) => (state = tr.state)
  dispatch(state.update(toggleMark(state, '**'), { userEvent: 'input' }))
  undo({ state, dispatch })
  expect(state.doc.toString()).toBe('word')
})
