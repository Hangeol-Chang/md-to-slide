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
