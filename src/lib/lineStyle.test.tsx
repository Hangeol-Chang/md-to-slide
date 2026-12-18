import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { describe, expect, it } from 'vitest'
import { Slide } from '../components/Slide'
import { remarkHideComments, remarkLineStyle } from './lineStyle'

const html = (md: string) =>
  renderToStaticMarkup(<Markdown remarkPlugins={[remarkGfm, remarkLineStyle]}>{md}</Markdown>)

describe('R3 line style', () => {
  it('styles the block and hides the braces', () => {
    expect(html('text {width: 30%, color: #FFFFFF}')).toBe('<p style="width:30%;color:#FFFFFF">text</p>')
    expect(html('## head {color: rgb(1, 2, 3)}')).toBe('<h2 style="color:rgb(1, 2, 3)">head</h2>')
    expect(html('**b** {font-weight: 700}')).toBe('<p style="font-weight:700"><strong>b</strong></p>')
  })

  it('applies to a list item, a table row, and the image it follows', () => {
    expect(html('- a {color: red}\n- b')).toContain('<li style="color:red">a</li>')
    expect(html('| h |\n| - |\n| c {color: red} |')).toContain('<tr style="color:red">')
    expect(html('| h |\n| - |\n| c | {color: red}')).toContain('<tr style="color:red">')
    expect(html('![a](x.png){width: 50%}')).toContain('<img src="x.png" alt="a" style="width:50%"/>')
  })

  it('takes a brace at the end of any line of a paragraph', () => {
    expect(html('one {color: red}\ntwo')).toBe('<p style="color:red">one\ntwo</p>')
  })

  it('keeps braces at the end of inline text that does not end the line', () => {
    expect(html('**config {port: 80}** is used')).toBe('<p><strong>config {port: 80}</strong> is used</p>')
    expect(html('**a {color: red}**')).toBe('<p style="color:red"><strong>a</strong></p>')
    expect(html('*a {color: red}*\nb')).toBe('<p style="color:red"><em>a</em>\nb</p>')
  })

  it('marks animation without writing CSS', () => {
    expect(html('x {animation: float}')).toBe('<p data-anim="float">x</p>')
  })

  it('ignores unknown keys and unsafe values', () => {
    expect(html('x {position: fixed, background: url(a.png), color: red}')).toBe('<p style="color:red">x</p>')
  })

  it('leaves code and non key-value braces literal', () => {
    expect(html('`a {color: red}`')).toBe('<p><code>a {color: red}</code></p>')
    expect(html('```\na {color: red}\n```')).toContain('a {color: red}')
    expect(html('set {a, b}')).toBe('<p>set {a, b}</p>')
    expect(html('{color: red} first')).toBe('<p>{color: red} first</p>')
  })

  it('does not execute raw HTML', () => {
    expect(html('<img src=x onerror=alert(1)>')).not.toContain('<img')
  })
})

describe('comments', () => {
  const hidden = (md: string) =>
    renderToStaticMarkup(<Markdown remarkPlugins={[remarkGfm, remarkHideComments, remarkLineStyle]}>{md}</Markdown>)

  it('never shows them, but keeps code and the rest of the line', () => {
    expect(hidden('<!-- todo -->')).toBe('')
    expect(hidden('a <!-- memo --> {color: red}')).toBe('<p style="color:red">a </p>')
    expect(hidden('<!-- a --> tail')).toBe(' tail')
    expect(hidden('`<!-- x -->`')).toBe('<p><code>&lt;!-- x --&gt;</code></p>')
  })
})

describe('page style precedence', () => {
  it('beats the frontmatter on its own slide only', () => {
    const slide = (text: string) => renderToStaticMarkup(<Slide text={text} meta={{ align: 'right' }} theme="dark" />)
    expect(slide('<!-- align: left -->\na')).toContain('data-align="left"')
    expect(slide('a')).toContain('data-align="right"')
  })
})
