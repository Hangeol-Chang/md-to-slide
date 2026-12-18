import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import App from './App'

vi.mock('./lib/sample', () => ({ SAMPLE: '---\ntheme: dark\ncolor: red\n---\n# a' }))

it('keeps the design button enabled when the frontmatter sets the design', () => {
  vi.stubGlobal('localStorage', { getItem: () => null })
  const button = /<button id="design-button"[^>]*>/.exec(renderToStaticMarkup(<App />))![0]
  expect(button).not.toContain('disabled')
})
