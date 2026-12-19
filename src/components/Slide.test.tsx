import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { Slide } from './Slide'

describe('Slide links', () => {
  const html = (href: string) => renderToStaticMarkup(<Slide text={`[a](${href})`} meta={{}} theme={'light' as never} />)

  it('adds https:// to a bare domain and keeps other links', () => {
    expect(html('www.example.com/a')).toContain('href="https://www.example.com/a"')
    expect(html('http://example.com')).toContain('href="http://example.com"')
    expect(html('#note')).toContain('href="#note"')
  })
})
