import { markdown } from '@codemirror/lang-markdown'
import { Prec, RangeSet, StateField, type EditorState } from '@codemirror/state'
import { Decoration, EditorView, GutterMarker, gutterLineClass, keymap } from '@codemirror/view'
import CodeMirror from '@uiw/react-codemirror'
import { useMemo, useRef } from 'react'
import { pageLines, parseDeck } from '../lib/deck'
import { formatKeymap } from '../lib/format'

interface Props {
  initial: string
  theme: 'light' | 'dark'
  onChange(text: string): void
  onImages(files: File[], view: EditorView): void
  /** 1-based line of the cursor, after every move or edit. */
  onCursor(line: number): void
  /** A click in the text, even one that leaves the cursor where it was. */
  onPick(): void
  onView(view: EditorView): void
}

const images = (data: DataTransfer | null) => [...(data?.files ?? [])].filter((f) => f.type.startsWith('image/'))

// Parsed only when the text changes, not on every cursor move.
const slideStarts = StateField.define<number[]>({
  create: (state) => parseDeck(state.doc.toString()).starts,
  update: (starts, tr) => (tr.docChanged ? parseDeck(tr.newDoc.toString()).starts : starts),
})

/** Start position of every line on the cursor's page, and whether it is the cursor line. */
function pageStarts(state: EditorState) {
  const { doc, selection } = state
  // Only the main cursor: the basic setup's active line marks every cursor of a multiple selection.
  const cursor = doc.lineAt(selection.main.head).number
  const [first, last] = pageLines(state.field(slideStarts), doc.lines, cursor)
  return Array.from({ length: last - first + 1 }, (_, i) => ({
    from: doc.line(first + i).from,
    current: first + i === cursor,
  }))
}

const marks = (name: string) => ({
  line: Decoration.line({ class: name }),
  gutter: new (class extends GutterMarker {
    elementClass = name
  })(),
})
const page = marks('cm-page')
const currentLine = marks('cm-page cm-page-cursor')

const pageHighlight = [
  slideStarts,
  EditorView.decorations.compute([slideStarts, 'doc', 'selection'], (state) =>
    Decoration.set(pageStarts(state).map(({ from, current }) => (current ? currentLine : page).line.range(from))),
  ),
  gutterLineClass.compute([slideStarts, 'doc', 'selection'], (state) =>
    RangeSet.of(pageStarts(state).map(({ from, current }) => (current ? currentLine : page).gutter.range(from))),
  ),
]

/** Remount (change key) to load another document, so undo cannot cross files. */
export function Editor({ initial, theme, onChange, onImages, onCursor, onPick, onView }: Props) {
  const handler = useRef(onImages)
  handler.current = onImages
  const cursor = useRef(onCursor)
  cursor.current = onCursor
  const extensions = useMemo(
    () => [
      markdown(),
      pageHighlight,
      // Above the default keymap, which binds Mod-i.
      Prec.high(keymap.of(formatKeymap)),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': '마크다운 편집기' }),
      EditorView.updateListener.of(({ state, selectionSet, docChanged }) => {
        if (selectionSet || docChanged) cursor.current(state.doc.lineAt(state.selection.main.head).number)
      }),
      EditorView.domEventHandlers({
        paste(event, view) {
          const files = images(event.clipboardData)
          // Office apps put a picture of copied text on the clipboard too; prefer the text.
          if (!files.length || event.clipboardData?.getData('text/plain')) return false
          event.preventDefault()
          handler.current(files, view)
          return true
        },
        drop(event, view) {
          const files = images(event.dataTransfer)
          if (!files.length) return false
          event.preventDefault()
          const position = view.posAtCoords({ x: event.clientX, y: event.clientY })
          if (position != null) view.dispatch({ selection: { anchor: position } })
          handler.current(files, view)
          return true
        },
      }),
    ],
    [],
  )
  return (
    <CodeMirror
      value={initial}
      theme={theme}
      height="100%"
      extensions={extensions}
      onChange={onChange}
      onCreateEditor={onView}
      // On the wrapper, so gutter clicks count. Deferred until the click's selection change is applied.
      onMouseUp={() => setTimeout(onPick)}
    />
  )
}
