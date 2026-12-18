import { createContext, memo, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ComponentProps, CSSProperties, Ref } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { pageStyle, type Meta, type Palette } from '../lib/deck'
import { FONT_FILE } from '../lib/files'
import { onceBlob } from '../lib/gif'
import { remarkColumns, remarkHideComments, remarkLineStyle, remarkTitle } from '../lib/lineStyle'

/** Relative image links are files in docs/. */
const resolve = (src: string) =>
  /^([a-z]+:|\/\/)/i.test(src) ? src : `${import.meta.env.BASE_URL}docs/${src.replace(/^(\.?\/)+/, '').replace(/[?#]/g, encodeURIComponent)}`

/** "www.example.com" has no scheme, so the browser would open it under this app. */
const external = (href?: string) => (href && /^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(href) ? `https://${href}` : href)

/** True in the presentation, where a "once" GIF plays again on every visit. */
const Replay = createContext(false)

// The preview keeps one URL per GIF, so typing never restarts it.
// ponytail: never revoked, one URL per "once" GIF seen in this tab.
const kept = new Map<string, string>()

/** The URL to show for a "once" GIF, undefined while it loads. An unreadable one keeps "src". */
function useOnce(src: string | undefined) {
  const replay = useContext(Replay)
  const [loaded, setLoaded] = useState<{ src: string; url: string }>()
  useEffect(() => {
    if (!src) return
    let live = true
    let own: string | undefined
    void onceBlob(src).then((blob) => {
      if (!live) return
      // A new URL starts the animation from its first frame.
      let url = replay ? undefined : kept.get(src)
      if (!url && blob) {
        url = URL.createObjectURL(blob)
        if (replay) own = url
        else kept.set(src, url)
      }
      setLoaded({ src, url: url ?? src })
    })
    return () => {
      live = false
      if (own) URL.revokeObjectURL(own)
    }
  }, [src, replay])
  return loaded?.src === src ? loaded?.url : undefined
}

function Img({ node: _, src, ...props }: ComponentProps<'img'> & { node?: unknown; 'data-playmode'?: string }) {
  const url = typeof src === 'string' && src ? resolve(src) : undefined
  const once = props['data-playmode'] === 'once'
  const played = useOnce(once ? url : undefined)
  return <img {...props} src={once ? played : url} />
}

const components: Components = {
  img: Img,
  // A link must not navigate away from unsaved work. "#..." links are footnotes.
  a: ({ node: _, href, ...props }) => (
    <a {...props} href={external(href)} {...(href?.startsWith('#') ? {} : { target: '_blank', rel: 'noreferrer' })} />
  ),
}

const WIDTH = 1280

interface Props {
  text: string
  meta: Meta
  theme: Palette
  ref?: Ref<HTMLDivElement>
  replay?: boolean
}

/** A 1280x720 canvas scaled to the width of its frame. */
export const Slide = memo(function Slide({ text, meta, theme, ref, replay = false }: Props) {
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
            '--valign': page.valign && { top: 'start', center: 'center', bottom: 'end' }[page.valign],
            // Only file names, so "font: Arial" cannot pick up an installed font.
            '--font': font && FONT_FILE.test(font) ? JSON.stringify(font) : undefined,
            background: page.background,
          } as CSSProperties
        }
      >
        <div className="content">
          <Replay value={replay}>
            <Markdown remarkPlugins={[remarkGfm, remarkColumns, remarkHideComments, remarkLineStyle, remarkTitle]} components={components}>
              {text}
            </Markdown>
          </Replay>
        </div>
      </div>
    </div>
  )
})
