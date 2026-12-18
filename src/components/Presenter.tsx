import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { pageStyle, type Deck, type Palette } from '../lib/deck'
import { back, counters, enterFullscreen, forward, wheelGate, type Position } from '../lib/present'
import { Slide } from './Slide'

interface Props {
  deck: Deck
  theme: Palette
  start: number
  onExit(): void
}

export function Presenter({ deck, theme, start, onExit }: Props) {
  const [position, setPosition] = useState<Position>({ slide: start, step: 0 })
  const root = useRef<HTMLDivElement>(null)
  const slide = useRef<HTMLDivElement>(null)
  const steps = useRef(0)
  const [count, setCount] = useState(0)
  const [full, setFull] = useState(() => !!document.fullscreenElement)
  const [wheel] = useState(() => wheelGate())
  const float = (pageStyle(deck.slides[position.slide]).animation ?? deck.meta.animation) !== 'none'

  useLayoutEffect(() => {
    const selector = float ? 'li, tbody tr, [data-sub], [data-anim="float"]' : '[data-anim="float"]'
    const items = [...slide.current!.querySelectorAll<HTMLElement>(selector)].filter(
      (item) => item.dataset.anim !== 'none',
    )
    steps.current = items.length
    setCount(items.length)
    items.forEach((item, i) => {
      item.dataset.step = i < position.step ? 'shown' : 'hidden'
    })
  }, [position, float])

  useEffect(() => {
    // Take focus so Space does not type into the editor or press the play button again.
    root.current!.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === ' ' || event.key === 'ArrowRight') {
        next()
      } else if (event.key === 'ArrowLeft') {
        previous()
      } else if (event.key === 'Escape') {
        // Browsers usually consume Escape in fullscreen; if one does not, only leave fullscreen.
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
        else onExit()
      }
      else return
      event.preventDefault()
    }
    const onFullscreen = () => {
      setFull(!!document.fullscreenElement)
      root.current!.focus()
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('fullscreenchange', onFullscreen)
    }
  }, [deck, onExit])

  function next() {
    setPosition((p) => forward(p, steps.current, deck.slides.length))
  }
  function previous() {
    setPosition((p) => back(p, steps.current))
  }
  const [animations, page] = counters(position, count, deck.slides.length)

  return (
    <div
      ref={root}
      className="presenter"
      data-palette={theme}
      role="dialog"
      aria-label="발표 화면"
      tabIndex={-1}
      onClick={(event) => {
        if ((event.target as Element).closest('a, button')) return
        if (event.clientX < window.innerWidth / 2) previous()
        else next()
      }}
      onContextMenu={(event) => {
        event.preventDefault()
        previous()
      }}
      onWheel={(event) => {
        // Ctrl+wheel is zoom.
        if (event.ctrlKey || !event.deltaY || !wheel(event.deltaY, event.timeStamp)) return
        if (event.deltaY > 0) next()
        else previous()
      }}
    >
      {/* keyed so a new slide starts hidden instead of fading items out */}
      <Slide key={position.slide} ref={slide} text={deck.slides[position.slide]} meta={deck.meta} theme={theme} replay />
      {!full && (
        <button
          className="fullscreen"
          // Keeps the focus, so Space does not press the button.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => void enterFullscreen(document.documentElement).then(() => root.current?.focus())}
        >
          전체 화면
        </button>
      )}
      <div className="counters">
        <span aria-label="애니메이션">{animations}</span>
        <span aria-label="페이지">{page}</span>
      </div>
    </div>
  )
}
