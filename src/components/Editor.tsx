import { markdown } from '@codemirror/lang-markdown'
import { Prec } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import CodeMirror from '@uiw/react-codemirror'
import { useMemo, useRef } from 'react'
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

/** Remount (change key) to load another document, so undo cannot cross files. */
export function Editor({ initial, theme, onChange, onImages, onCursor, onPick, onView }: Props) {
  const handler = useRef(onImages)
  handler.current = onImages
  const cursor = useRef(onCursor)
  cursor.current = onCursor
  const extensions = useMemo(
    () => [
      markdown(),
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
