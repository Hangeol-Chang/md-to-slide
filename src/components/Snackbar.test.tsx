import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { showSnackbar, Snackbar } from './Snackbar'

it('shows a message, restarts the time on a new one, then clears it', () => {
  vi.useFakeTimers()
  const draw = () => renderToStaticMarkup(<Snackbar />)

  showSnackbar('first')
  vi.advanceTimersByTime(1500)
  showSnackbar('second')
  vi.advanceTimersByTime(1999)
  expect(draw()).toContain('<span>second</span>')
  vi.advanceTimersByTime(1)
  expect(draw()).toBe('<div class="snackbar" role="status"></div>')

  vi.useRealTimers()
})
