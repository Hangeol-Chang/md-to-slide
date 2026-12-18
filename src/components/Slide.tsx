import { memo, useLayoutEffect, useRef } from 'react'
import type { CSSProperties, Ref } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { pageStyle, type Meta, type Palette } from '../lib/deck'
import { FONT_FILE } from '../lib/files'
import { remarkColumns, remarkHideComments, remarkLineStyle, remarkTitle } from '../lib/lineStyle'

/** Relative image links are files in docs/. */
const resolve = (src: string) =>
  /^([a-z]+:|\/\/)/i.test(src) ? src : `${import.meta.env.BASE_URL}docs/${src.replace(/^(\.?\/)+/, '').replace(/[?#]/g, encodeURIComponent)}`

const components: Components = {
  img: ({ node: _, src, ...props }) => <img {...props} src={typeof src === 'string' && src ? resolve(src) : undefined} />,
  // A link must not navigate away from unsaved work. "#..." links are footnotes.
  a: ({ node: _, href, ...props }) => (
    <a {...props} href={href} {...(href?.startsWith('#') ? {} : { target: '_blank', rel: 'noreferrer' })} />
  ),
}

const WIDTH = 1280

interface Props {
  text: string
  meta: Meta
  theme: Palette
  ref?: Ref<HTMLDivElement>
}

/** A 1280x720 canvas scaled to the width of its frame. */
export const Slide = memo(function Slide({ text, meta, theme, ref }: Props) {
  const frame = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = frame.current!
    const fit = () => element.style.setProperty('--scale', String(element.clientWidth / WIDTH))
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const page = pageStyle(text)
  const { align = 'center', color, font } = { ...meta, ...page }
  const columns = page.columns
    ?.split(':')
    .map((part) => `minmax(0, ${part.trim()}fr)`)
    .join(' ')
  return (
    <div className="frame" ref={frame}>
      <div
        ref={ref}
        className="slide"
        data-palette={theme}
        data-align={align}
        style={
          {
            '--accent': color,
            '--columns': columns,
            // Only file names, so "font: Arial" cannot pick up an installed font.
            '--font': font && FONT_FILE.test(font) ? JSON.stringify(font) : undefined,
            background: page.background,
          } as CSSProperties
        }
      >
        <div className="content">
          <Markdown remarkPlugins={[remarkGfm, remarkColumns, remarkHideComments, remarkLineStyle, remarkTitle]} components={components}>
            {text}
          </Markdown>
        </div>
      </div>
    </div>
  )
})
