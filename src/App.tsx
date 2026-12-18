import { isolateHistory } from '@codemirror/commands'
import type { EditorView } from '@codemirror/view'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Editor } from './components/Editor'
import { Presenter } from './components/Presenter'
import { Slide } from './components/Slide'
import { showSnackbar, Snackbar } from './components/Snackbar'
import { contentPos, PALETTES, pageStyle, parseDeck, slideAt, themeChanges, type Palette } from './lib/deck'
import {
  createDoc,
  createMarkdown,
  deleteMarkdown,
  FONT_FILE,
  listMarkdown,
  loadFont,
  openDoc,
  saveFont,
  saveImage,
  type Doc,
} from './lib/files'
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
  // Undefined while the list is being read.
  const [files, setFiles] = useState<string[]>()
  const [doc, setDoc] = useState<Doc>(() => createDoc('', SAMPLE))
  const [docId, setDocId] = useState(0)
  const [text, setText] = useState(doc.text)
  const [error, setError] = useState('')
  // Apart from "error": an autosave ending later must not clear or replace another failure.
  const [saveError, setSaveError] = useState('')
  const [editorTheme, setEditorTheme] = usePalette('editorTheme')
  const [slideTheme, setSlideTheme] = usePalette('slideTheme')
  const [split, setSplit] = useState((6.5 / 11) * 100) // editor : preview = 6.5 : 4.5
  const [presenting, setPresenting] = useState<number>()
  const [notice, setNotice] = useState('')
  const [missingFonts, setMissingFonts] = useState<string[]>([])
  // Bumped when a font file may have appeared, so missing fonts are tried again.
  const [fontTry, setFontTry] = useState(0)
  const fontInput = useRef<HTMLInputElement>(null)
  const busy = useRef(false)
  const current = useRef(doc)
  const editor = useRef<EditorView>(null)
  // Bumped after each save so the status text re-reads doc.dirty().
  const [, setSaves] = useState(0)

  const deck = useMemo(() => parseDeck(text), [text])
  const theme = deck.meta.theme ?? slideTheme
  const [line, setLine] = useState(1)
  const active = slideAt(deck.starts, line)
  const slideElements = useRef<(HTMLDivElement | null)[]>([])
  const activeRef = useRef(active)
  activeRef.current = active
  // "nearest" does nothing while the slide is already fully in view.
  // Braces: newer browsers return a Promise here, and an effect must not return one.
  const reveal = () => {
    slideElements.current[activeRef.current]?.scrollIntoView({ block: 'nearest' })
  }
  useEffect(reveal, [active, docId])
  // Same object while the values are the same, so unchanged slides are not rendered again.
  const metaKey = JSON.stringify(deck.meta)
  const meta = useMemo(() => deck.meta, [metaKey])

  const fontNames = JSON.stringify([
    ...new Set([deck.meta.font, ...deck.slides.map((slide) => pageStyle(slide).font)].filter(Boolean)),
  ])
  useEffect(() => {
    let current = true
    const names: string[] = JSON.parse(fontNames)
    void Promise.all(names.map(async (name) => ((await loadFont(name)) ? '' : name))).then((failed) => {
      if (current) setMissingFonts(failed.filter(Boolean))
    })
    return () => {
      current = false
    }
  }, [fontNames, fontTry, docId])

  async function addFonts(files: File[]) {
    setError('')
    const saved: string[] = []
    const failed: string[] = []
    for (const file of files) {
      try {
        saved.push(await saveFont(file))
      } catch (e) {
        failed.push(reason(e))
      }
    }
    if (failed.length) setError(`글꼴을 저장하지 못했습니다. (${failed.join(' / ')})`)
    if (!saved.length) return
    setNotice(`글꼴을 저장했습니다. ${saved.map((name) => `font: ${name}`).join(', ')} 처럼 쓰세요.`)
    setFontTry((n) => n + 1)
  }

  useEffect(() => {
    document.title = deck.meta.title ?? (doc.name || 'md-to-slide')
  }, [deck.meta.title, doc])

  const save = useCallback(async (target: Doc) => {
    try {
      await target.save()
      setSaveError('')
      return true
    } catch (e) {
      setSaveError(`${target.name} 저장에 실패했습니다. 내용은 편집기에 남아 있습니다. (${reason(e)})`)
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
        const target = current.current
        // The example has no file, so save() succeeds there without writing.
        void save(target).then((ok) => ok && target.name && showSnackbar('저장되었습니다.'))
      }
    }
    // A file dropped outside the editor would otherwise replace the page.
    const onDrag = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault()
    }
    // Capture, so the editor does not insert a dropped font file as text.
    const onFontDrop = (event: DragEvent) => {
      const dropped = [...(event.dataTransfer?.files ?? [])]
      const others = dropped.filter((file) => !file.type.startsWith('image/'))
      const inEditor = (event.target as Element).closest?.('.cm-editor')
      // The editor keeps its own handling of other files.
      if (!others.length || (inEditor && !others.some((file) => FONT_FILE.test(file.name)))) return
      // With images too, the event stays untouched: the editor ignores a prevented drop.
      if (others.length === dropped.length) {
        event.preventDefault()
        event.stopPropagation()
        // The editor never sees this drop, so clear its drop cursor.
        document.querySelector('.cm-content')?.dispatchEvent(new DragEvent('dragleave'))
      }
      void addFonts(others)
    }
    // A copied-in font is found when the user comes back to the page.
    const onFocus = () => setFontTry((n) => n + 1)
    window.addEventListener('drop', onFontDrop, true)
    window.addEventListener('focus', onFocus)
    window.addEventListener('beforeunload', onUnload)
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('keydown', onKey)
    window.addEventListener('dragover', onDrag)
    window.addEventListener('drop', onDrag)
    return () => {
      window.removeEventListener('drop', onFontDrop, true)
      window.removeEventListener('focus', onFocus)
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
    setLine(1)
    setNotice('')
    setSaveError('')
  }

  /** One file operation at a time. */
  async function run(action: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    try {
      setError('')
      await action()
    } catch (e) {
      setError(reason(e))
    } finally {
      busy.current = false
    }
  }

  async function load(name: string) {
    try {
      return await openDoc(name)
    } catch (e) {
      throw new Error(`${name} 파일을 열 수 없습니다. UTF-8 파일인지, 서버가 켜져 있는지 확인하세요. (${reason(e)})`)
    }
  }

  /** Saves, then reads the next document. Typing during the read saves and reads again. */
  async function switchTo(open: () => Promise<Doc>) {
    let next: Doc
    do {
      if (!(await leave())) return
      next = await open()
    } while (current.current.name && current.current.dirty())
    show(next)
  }

  async function refreshList() {
    setFiles(undefined)
    try {
      setFiles(await listMarkdown())
    } catch (e) {
      document.getElementById('files')?.hidePopover()
      setError(`문서 목록을 읽지 못했습니다. (${reason(e)})`)
    }
  }

  const openFile = async (name: string) => {
    // Reopening would remount the editor and lose the cursor and undo history.
    if (name !== current.current.name) await run(() => switchTo(() => load(name)))
  }

  const deleteFile = (name: string) =>
    run(async () => {
      if (!confirm(`${name} 파일을 삭제할까요? 되돌릴 수 없습니다.`)) return
      const open = name === current.current.name
      try {
        // The open document deletes itself, so autosave cannot write it again.
        await (open ? current.current.remove() : deleteMarkdown(name))
      } catch (e) {
        document.getElementById('files')?.hidePopover()
        throw new Error(`${name} 파일을 삭제하지 못했습니다. (${reason(e)})`)
      }
      if (open) show(createDoc('', SAMPLE))
      setFiles((list) => list?.filter((other) => other !== name))
    })

  // Through switchTo, so the open document is saved first.
  const showSample = () => run(() => switchTo(async () => createDoc('', SAMPLE)))

  const newFile = () =>
    run(async () => {
      const input = prompt('새 파일 이름')
      if (!input?.trim()) return
      let name: string | undefined
      // Created only after leaving succeeds, so a cancelled switch leaves no empty file.
      await switchTo(async () => load((name ??= await createMarkdown(input, theme))))
    })

  async function insertImages(dropped: File[], view: EditorView) {
    if (!doc.name) {
      setError('이미지를 저장하려면 먼저 문서를 열거나 새 파일을 만드세요.')
      return
    }
    try {
      setError('')
      for (const file of dropped) {
        const path = await saveImage(file)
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

  /** The frontmatter wins over the screen's choice, so a new design is written there too. */
  function chooseDesign(name: Palette) {
    if (name === theme) return
    setSlideTheme(name)
    const view = editor.current
    if (!view) return
    const changes = themeChanges(view.state.doc.toString(), name)
    if (!changes.length) return
    view.dispatch({ changes, annotations: isolateHistory.of('full'), userEvent: 'input' })
    view.focus() // so Ctrl+Z works at once
  }

  function goToSlide(slide: number) {
    const view = editor.current
    if (!view) return
    // A cursor in the frontmatter is above slide 1, not on it.
    const here = slide === active && line >= deck.starts[slide]
    view.dispatch({
      selection: here ? undefined : { anchor: contentPos(view.state.doc.toString(), slide) },
      scrollIntoView: true,
    })
    view.focus()
  }

  const resize = (percent: number) => setSplit(Math.min(85, Math.max(15, percent)))

  return (
    <div className="app" data-palette={editorTheme}>
      <header className="toolbar">
        <button popoverTarget="files" onClick={refreshList}>열기</button>
        <div id="files" className="files" popover="auto">
          {!files ? (
            <span className="status">불러오는 중…</span>
          ) : !files.length ? (
            <span className="status">문서가 없습니다</span>
          ) : (
            files.map((name) => (
              <div key={name} className="file-row">
                <button
                  popoverTarget="files"
                  popoverTargetAction="hide"
                  aria-current={name === doc.name}
                  onClick={() => void openFile(name)}
                >
                  {name}
                </button>
                <button aria-label={`${name} 삭제`} title="삭제" onClick={() => void deleteFile(name)}>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5" />
                  </svg>
                </button>
              </div>
            ))
          )}
        </div>
        <button onClick={newFile}>새 파일</button>
        <button onClick={showSample}>예시 문서 보기</button>
        <span className="status" role="status">
          {!doc.name ? '예제 (저장되지 않음)' : `${doc.name} · ${doc.dirty() ? '저장 안 됨' : '저장됨'}`}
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
        <div className="design-picker">
          <span id="design-label">슬라이드 디자인</span>
          <button id="design-button" aria-labelledby="design-label design-button" popoverTarget="designs">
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
              onClick={() => chooseDesign(name)}
            >
              {/* Choosing another design replaces the frontmatter colour with its accent. */}
              <Swatches palette={name} color={name === theme ? meta.color : undefined} />
              {LABELS[name]}
            </button>
          ))}
        </div>
        <button onClick={() => fontInput.current!.click()}>글꼴 추가</button>
        <input
          ref={fontInput}
          type="file"
          accept=".ttf,.otf,.woff,.woff2"
          multiple
          hidden
          onChange={(e) => {
            void addFonts([...e.target.files!])
            e.target.value = ''
          }}
        />
        <button onClick={() => window.print()}>PDF 내보내기</button>
        <button className="start" aria-label="발표 시작" title="발표 시작" onClick={() => present(0)}>▶</button>
      </header>
      {(error || saveError) && (
        <div className="error" role="alert">
          {[error, saveError].filter(Boolean).join(' ')}
        </div>
      )}
      {notice && (
        <div className="warning" role="status">
          {notice} <button onClick={() => setNotice('')}>닫기</button>
        </div>
      )}
      <main className="split">
        <section className="editor-pane" style={{ width: `${split}%` }}>
          <Editor
            key={docId}
            initial={doc.text}
            theme={editorTheme}
            onChange={(value) => {
              doc.set(value)
              setText(value)
            }}
            onImages={insertImages}
            onCursor={setLine}
            onPick={reveal}
            onView={(view) => (editor.current = view)}
          />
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
          {missingFonts.map((name) => (
            <div key={name} className="warning" role="alert">
              글꼴 {name}을(를) 불러오지 못해 Pretendard를 사용합니다.
            </div>
          ))}
          {deck.slides.map((slide, i) => (
            <div
              key={i}
              ref={(element) => {
                slideElements.current[i] = element
              }}
              className="preview-slide"
              aria-current={i === active}
              onClick={(e) => {
                // Play buttons and links keep the cursor; so does selecting slide text to copy it.
                if ((e.target as Element).closest('button, a') || getSelection()?.toString()) return
                goToSlide(i)
              }}
            >
              <Slide text={slide} meta={meta} theme={theme} />
              <button className="play" aria-label={`${i + 1}번 슬라이드부터 발표`} onClick={() => present(i)}>
                ▶
              </button>
            </div>
          ))}
        </section>
      </main>
      {presenting !== undefined && <Presenter deck={deck} theme={theme} start={presenting} onExit={exit} />}
      <Snackbar />
    </div>
  )
}
