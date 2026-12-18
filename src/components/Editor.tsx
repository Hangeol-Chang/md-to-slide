import { markdown } from '@codemirror/lang-markdown'
import { EditorView } from '@codemirror/view'
import CodeMirror from '@uiw/react-codemirror'
import { useMemo, useRef } from 'react'

interface Props {
  initial: string
  theme: 'light' | 'dark'
  onChange(text: string): void
  onImages(files: File[], view: EditorView): void
}

const images = (data: DataTransfer | null) => [...(data?.files ?? [])].filter((f) => f.type.startsWith('image/'))

/** Remount (change key) to load another document, so undo cannot cross files. */
export function Editor({ initial, theme, onChange, onImages }: Props) {
  const handler = useRef(onImages)
  handler.current = onImages
  const extensions = useMemo(
    () => [
      markdown(),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': '마크다운 편집기' }),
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
  return <CodeMirror value={initial} theme={theme} height="100%" extensions={extensions} onChange={onChange} />
}
