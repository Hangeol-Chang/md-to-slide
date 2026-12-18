import { useSyncExternalStore } from 'react'

let message = ''
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

function set(next: string) {
  message = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const read = () => message

/** Shows a short notice at the top of the screen. A new call replaces the current one and restarts the time. */
export function showSnackbar(text: string, duration = 2000) {
  clearTimeout(timer)
  set(text)
  timer = setTimeout(() => set(''), duration)
}

/** Draws what showSnackbar asked for. Mount it once. */
export function Snackbar() {
  const text = useSyncExternalStore(subscribe, read, read)
  // The empty box stays mounted, so screen readers announce what appears in it.
  return (
    <div className="snackbar" role="status">
      {text && <span>{text}</span>}
    </div>
  )
}
