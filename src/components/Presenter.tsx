import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { pageStyle, type Deck, type Palette } from '../lib/deck'
import { back, forward, type Position } from '../lib/present'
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
  const float = (pageStyle(deck.slides[position.slide]).animation ?? deck.meta.animation) !== 'none'

  useLayoutEffect(() => {
    const selector = float ? 'li, tbody tr, [data-sub], [data-anim="float"]' : '[data-anim="float"]'
    const items = [...slide.current!.querySelectorAll<HTMLElement>(selector)].filter(
      (item) => item.dataset.anim !== 'none',
    )
    steps.current = items.length
    items.forEach((item, i) => {
      item.dataset.step = i < position.step ? 'shown' : 'hidden'
    })
  }, [position, float])

  useEffect(() => {
    // Take focus so Space does not type into the editor or press the play button again.
    root.current!.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === ' ' || event.key === 'ArrowRight') {
        setPosition((p) => forward(p, steps.current, deck.slides.length))
      } else if (event.key === 'ArrowLeft') {
        setPosition((p) => back(p, steps.current))
      } else if (event.key === 'Escape') onExit()
      else return
      event.preventDefault()
    }
    // In fullscreen the browser consumes Escape, so leaving fullscreen is the exit signal.
    const onFullscreen = () => !document.fullscreenElement && onExit()
    window.addEventListener('keydown', onKey)
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('fullscreenchange', onFullscreen)
    }
  }, [deck, onExit])

  return (
    <div
      ref={root}
      className="presenter"
      data-palette={theme}
      role="dialog"
      aria-label="발표 화면"
      tabIndex={-1}
      onClick={(event) => {
        if ((event.target as Element).closest('a')) return
        setPosition((p) => forward(p, steps.current, deck.slides.length))
      }}
    >
      {/* keyed so a new slide starts hidden instead of fading items out */}
      <Slide key={position.slide} ref={slide} text={deck.slides[position.slide]} meta={deck.meta} theme={theme} />
    </div>
  )
}
