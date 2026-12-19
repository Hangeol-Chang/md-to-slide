export interface Position {
  slide: number
  /** Revealed items on the slide. Infinity means all of them. */
  step: number
}

export function forward({ slide, step }: Position, steps: number, slides: number): Position {
  if (step < steps) return { slide, step: step + 1 }
  if (slide < slides - 1) return { slide: slide + 1, step: 0 }
  return { slide, step: steps }
}

export function back({ slide, step }: Position, steps: number): Position {
  const shown = Math.min(step, steps)
  if (shown > 0) return { slide, step: shown - 1 }
  if (slide > 0) return { slide: slide - 1, step: Infinity }
  return { slide, step: 0 }
}

/** "revealed/all" for the slide's animations, then "page/pages". */
export function counters({ slide, step }: Position, steps: number, slides: number) {
  return [`${Math.min(step, steps)}/${steps}`, `${slide + 1}/${slides}`]
}

/**
 * Lets one event through per wheel notch or swipe: the next needs a pause or a turn the other way.
 * ponytail: notches turned less than "quiet" ms apart count as one.
 */
export function wheelGate(quiet = 200) {
  let time = -Infinity
  let direction = 0
  return (delta: number, now: number) => {
    const open = now - time > quiet || Math.sign(delta) !== direction
    time = now
    direction = Math.sign(delta)
    return open
  }
}

export async function enterFullscreen(element: Pick<Element, 'requestFullscreen'>) {
  try {
    await element.requestFullscreen()
  } catch {
    // Refused or unsupported: the presentation goes on in the window.
  }
}
