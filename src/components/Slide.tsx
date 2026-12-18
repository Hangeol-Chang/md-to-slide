import { createContext, memo, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ComponentProps, CSSProperties, Ref } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Meta, Palette } from '../lib/deck'
import type { ImageSource } from '../lib/files'
import { remarkLineStyle } from '../lib/lineStyle'

export const ImageContext = createContext<ImageSource | undefined>(undefined)

function Image({ src, alt, ...rest }: ComponentProps<'img'>) {
  const source = useContext(ImageContext)
  const local = typeof src === 'string' && !!source && !/^([a-z]+:|\/\/)/i.test(src)
  const [loaded, setLoaded] = useState<{ src: string; url?: string }>()
  useEffect(() => {
    if (!local) return
    let live = true
    void source.resolve(src).then((url) => live && setLoaded({ src, url }))
    return () => {
      live = false
    }
  }, [local, source, src])
  const url = local ? (loaded?.src === src ? loaded.url : undefined) : src
  return <img {...rest} src={url || undefined} alt={alt} />
}

const components: Components = {
  img: ({ node: _, ...props }) => <Image {...props} />,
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
  return (
    <div className="frame" ref={frame}>
      <div
        ref={ref}
        className="slide"
        data-palette={theme}
        data-align={meta.align ?? 'center'}
        style={meta.color ? ({ '--accent': meta.color } as CSSProperties) : undefined}
      >
        <div className="content">
          <Markdown remarkPlugins={[remarkGfm, remarkLineStyle]} components={components}>
            {text}
          </Markdown>
        </div>
      </div>
    </div>
  )
})
