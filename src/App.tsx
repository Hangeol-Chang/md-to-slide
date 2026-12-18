import type { EditorView } from '@codemirror/view'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Editor } from './components/Editor'
import { Presenter } from './components/Presenter'
import { ImageContext, Slide } from './components/Slide'
import { PALETTES, parseDeck, type Palette } from './lib/deck'
import { createDoc, createMarkdown, imageSource, listMarkdown, openDoc, saveImage, type Doc } from './lib/files'
import { SAMPLE } from './lib/sample'

const LABELS: Record<Palette, string> = { dark: '다크', light: '라이트' }

function Swatches({ palette, color }: { palette: Palette; color?: string }) {
  return (
    <span
      className="swatches"
      data-palette={palette}
      style={color ? ({ '--accent': color } as CSSProperties) : undefined}
      aria-hidden="true"
    >
      <i style={{ background: 'var(--bg)' }} />
      <i style={{ background: 'var(--accent)' }} />
      <i style={{ background: 'var(--sub)' }} />
    </span>
  )
}

function usePalette(key: string) {
  const [value, setValue] = useState<Palette>(() => {
    const stored = localStorage.getItem(key)
    return PALETTES.find((p) => p === stored) ?? 'dark'
  })
  useEffect(() => localStorage.setItem(key, value), [key, value])
  return [value, setValue] as const
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error))

export default function App() {
  const [dir, setDir] = useState<FileSystemDirectoryHandle>()
  const [files, setFiles] = useState<string[]>([])
  const [doc, setDoc] = useState<Doc>(() => createDoc('', SAMPLE))
  const [docId, setDocId] = useState(0)
  const [text, setText] = useState(doc.text)
  const [error, setError] = useState('')
  const [editorTheme, setEditorTheme] = usePalette('editorTheme')
  const [slideTheme, setSlideTheme] = usePalette('slideTheme')
  const [split, setSplit] = useState(45)
  const [presenting, setPresenting] = useState<number>()
  const busy = useRef(false)
  const current = useRef(doc)
  // Bumped after each save so the status text re-reads doc.dirty().
  const [, setSaves] = useState(0)

  const deck = useMemo(() => parseDeck(text), [text])
  const theme = deck.meta.theme ?? slideTheme
  // Same object while the values are the same, so unchanged slides are not rendered again.
  const metaKey = JSON.stringify(deck.meta)
  const meta = useMemo(() => deck.meta, [metaKey])
  const source = useMemo(() => dir && imageSource(dir), [dir])
  useEffect(() => () => source?.dispose(), [source])

  useEffect(() => {
    document.title = deck.meta.title ?? (doc.name || 'md-to-slide')
  }, [deck.meta.title, doc])

  const save = useCallback(async (target: Doc) => {
    try {
      await target.save()
      setError('')
      return true
    } catch (e) {
      setError(`${target.name} 저장에 실패했습니다. 내용은 편집기에 남아 있습니다. (${reason(e)})`)
      return false
    } finally {
      setSaves((n) => n + 1)
    }
  }, [])

  // Autosave.
  useEffect(() => {
    if (!doc.dirty() || !doc.name) return
    const timer = setTimeout(() => void save(doc), 500)
    return () => clearTimeout(timer)
  }, [text, doc, save])

  useEffect(() => {
    const onUnload = (event: BeforeUnloadEvent) => {
      if (!current.current.dirty()) return
      void save(current.current)
      event.preventDefault()
    }
    const onHide = () => document.hidden && void save(current.current)
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void save(current.current)
      }
    }
    // A file dropped outside the editor would otherwise replace the page.
    const onDrag = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
    }
    window.addEventListener('beforeunload', onUnload)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('keydown', onKey)
    window.addEventListener('dragover', onDrag)
    window.addEventListener('drop', onDrag)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('dragover', onDrag)
      window.removeEventListener('drop', onDrag)
    }
  }, [save])

  /** Puts the current document on disk. False means the switch must not happen. */
  async function leave() {
    const leaving = current.current
    if (!leaving.name) {
      return !leaving.dirty() || confirm('예제에 작성한 내용은 저장되지 않고 사라집니다. 계속할까요?')
    }
    // Loop: the user may keep typing while a write is in flight.
    do {
      if (!(await save(leaving))) return false
    } while (leaving.dirty())
    return true
  }

  function show(next: Doc) {
    current.current = next
    setDoc(next)
    setDocId((id) => id + 1)
    setText(next.text)
  }

  /** One file operation at a time. */
  async function run(action: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    try {
      setError('')
      await action()
    } catch (e) {
      if ((e as DOMException).name !== 'AbortError') setError(reason(e))
    } finally {
      busy.current = false
    }
  }

  async function load(folder: FileSystemDirectoryHandle, name: string) {
    try {
      return await openDoc(folder, name)
    } catch (e) {
      throw new Error(`${name} 파일을 열 수 없습니다. UTF-8 파일인지 확인하세요. (${reason(e)})`)
    }
  }

  /** Saves, then reads the next document. Typing during the read saves and reads again. */
  async function switchTo(open: () => Promise<Doc>, beforeShow?: () => void) {
    let next: Doc
    do {
      if (!(await leave())) return
      next = await open()
    } while (current.current.name && current.current.dirty())
    beforeShow?.()
    show(next)
  }

  const openFolder = () =>
    run(async () => {
      const folder = await window.showDirectoryPicker({ mode: 'readwrite' })
      const names = await listMarkdown(folder)
      await switchTo(
        async () => {
          if (!names.length) return createDoc('', '')
          try {
            return await load(folder, names[0])
          } catch (e) {
            // One unreadable file must not lock the folder; the others stay selectable.
            setError(reason(e))
            return createDoc('', '')
          }
        },
        () => {
          setDir(folder)
          setFiles(names)
        },
      )
    })

  const openFile = (name: string) =>
    run(async () => {
      if (dir) await switchTo(() => load(dir, name))
    })

  const newFile = () =>
    run(async () => {
      if (!dir) return
      const input = prompt('새 파일 이름')
      if (!input?.trim()) return
      const name = await createMarkdown(dir, input)
      setFiles(await listMarkdown(dir))
      await switchTo(() => load(dir, name))
    })

  async function insertImages(dropped: File[], view: EditorView) {
    if (!dir || !doc.name) {
      setError('이미지를 저장하려면 먼저 폴더를 열고 파일을 선택하세요.')
      return
    }
    try {
      setError('')
      for (const file of dropped) {
        const path = await saveImage(dir, file)
        if (current.current !== doc) return // switched files meanwhile
        view.dispatch(view.state.replaceSelection(`![](${path})`))
      }
    } catch (e) {
      setError(`이미지를 저장하지 못했습니다. (${reason(e)})`)
    }
  }

  function present(slide: number) {
    void document.documentElement.requestFullscreen().catch(() => {})
    setPresenting(slide)
  }

  const exit = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    setPresenting(undefined)
  }, [])

  const resize = (percent: number) => setSplit(Math.min(85, Math.max(15, percent)))

  return (
    <ImageContext value={source}>
      <div className="app" data-palette={editorTheme}>
        <header className="toolbar">
          <button onClick={openFolder}>폴더 열기</button>
          {dir && (
            <>
              <select aria-label="파일" value={doc.name} onChange={(e) => void openFile(e.target.value)}>
                {!doc.name && <option value="">파일 선택</option>}
                {files.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
              <button onClick={newFile}>새 파일</button>
            </>
          )}
          <span className="status" role="status">
            {!dir ? '예제 (저장되지 않음)' : !doc.name ? (files.length ? '파일을 선택하세요' : '새 파일을 만드세요') : doc.dirty() ? '저장 안 됨' : '저장됨'}
          </span>
          <span className="spacer" />
          <label className="theme-switch">
            <input
              type="checkbox"
              role="switch"
              aria-label="에디터 라이트 모드"
              checked={editorTheme === 'light'}
              onChange={(e) => setEditorTheme(e.target.checked ? 'light' : 'dark')}
            />
            <svg className="moon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z" />
            </svg>
            <svg className="sun" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="4" />
              <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19" />
            </svg>
          </label>
          {/* A disabled button shows no tooltip everywhere, so the reason sits on a wrapper. */}
          <div className="design-picker" title={deck.meta.theme && 'frontmatter의 theme 값이 우선합니다'}>
            <span id="design-label">슬라이드 디자인</span>
            <button id="design-button" aria-labelledby="design-label design-button" popoverTarget="designs" disabled={!!deck.meta.theme}>
              <Swatches palette={theme} color={meta.color} />
              {LABELS[theme]} ▾
            </button>
          </div>
          <div id="designs" className="designs" popover="auto">
            {PALETTES.map((name) => (
              <button
                key={name}
                popoverTarget="designs"
                popoverTargetAction="hide"
                aria-pressed={name === theme}
                onClick={() => setSlideTheme(name)}
              >
                <Swatches palette={name} color={meta.color} />
                {LABELS[name]}
              </button>
            ))}
          </div>
          <button onClick={() => window.print()}>PDF 내보내기</button>
          <button className="start" aria-label="발표 시작" title="발표 시작" onClick={() => present(0)}>▶</button>
        </header>
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <main className="split">
          <section className="editor-pane" style={{ width: `${split}%` }}>
            {/* The sample is editable without a folder; an open folder with no file is not. */}
            {dir && !doc.name ? (
              <p className="empty">
                {files.length ? '위에서 파일을 선택하세요.' : '이 폴더에는 md 파일이 없습니다. "새 파일"을 누르세요.'}
              </p>
            ) : (
              <Editor
                key={docId}
                initial={doc.text}
                theme={editorTheme}
                onChange={(value) => {
                  doc.set(value)
                  setText(value)
                }}
                onImages={insertImages}
              />
            )}
          </section>
          <div
            className="divider"
            role="separator"
            aria-orientation="vertical"
            aria-label="편집기와 미리보기 크기 조절"
            aria-valuenow={Math.round(split)}
            aria-valuemin={15}
            aria-valuemax={85}
            tabIndex={0}
            onPointerDown={(e) => {
              e.preventDefault()
              e.currentTarget.setPointerCapture(e.pointerId)
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) resize((e.clientX / window.innerWidth) * 100)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft') resize(split - 2)
              if (e.key === 'ArrowRight') resize(split + 2)
            }}
          />
          <section className="preview" aria-label="미리보기">
            {deck.warnings.map((warning) => (
              <div key={warning} className="warning" role="alert">
                {warning}
              </div>
            ))}
            {deck.slides.map((slide, i) => (
              <div key={i} className="preview-slide">
                <Slide text={slide} meta={meta} theme={theme} />
                <button className="play" aria-label={`${i + 1}번 슬라이드부터 발표`} onClick={() => present(i)}>
                  ▶
                </button>
              </div>
            ))}
          </section>
        </main>
        {presenting !== undefined && <Presenter deck={deck} theme={theme} start={presenting} onExit={exit} />}
      </div>
    </ImageContext>
  )
}
