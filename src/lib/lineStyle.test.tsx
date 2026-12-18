import { renderToStaticMarkup } from 'react-dom/server'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { describe, expect, it } from 'vitest'
import { Slide } from '../components/Slide'
import { remarkHideComments, remarkLineStyle } from './lineStyle'

const slide = (md: string) => renderToStaticMarkup(<Slide text={md} meta={{}} theme="dark" />)

describe('two columns', () => {
  const two = '## t\n\n<!-- column -->\n- a {color: red}\n<!-- column -->\nb'

  it('keeps the title full width and puts each marked block in a column', () => {
    const out = slide(two)
    expect(out).toMatch(/<h2 data-title-end="">t<\/h2>\s*<div class="columns">\s*<div class="column">/)
    expect(out).toMatch(/<li style="color:red">a<\/li>\s*<\/ul>\s*<\/div>\s*<div class="column">\s*<p>b<\/p>\s*<\/div>\s*<\/div>/)
    expect(out).not.toContain('<!--')
  })

  it('takes the ratio from the page comment and ignores a bad one', () => {
    expect(slide(`<!-- columns: 6:4 -->\n${two}`)).toContain('--columns:minmax(0, 6fr) minmax(0, 4fr)')
    for (const bad of ['0:1', 'abc', '1:2:3', '1.5:1']) {
      expect(slide(`<!-- columns: ${bad} -->\n${two}`)).not.toContain('--columns')
    }
  })

  it('needs two markers, keeps a third in the right column, and leaves code alone', () => {
    expect(slide('a\n\n<!-- column -->\nb')).not.toContain('class="column')
    const three = slide('<!-- column -->\na\n<!-- column -->\nb\n<!-- column -->\nc')
    expect(three.match(/class="column"/g)).toHaveLength(2)
    expect(three).toMatch(/<p>b<\/p>\s*<p>c<\/p>\s*<\/div>/)
    const code = slide('```\n<!-- column -->\n<!-- column -->\n```')
    expect(code).not.toContain('class="column')
    expect(code).toContain('&lt;!-- column --&gt;')
  })

  it('splits right after a list or table with no blank line', () => {
    const out = slide('<!-- column -->\n| h |\n| - |\n| 1 |\n<!-- column -->\n- x')
    expect(out).toMatch(/<\/table>\s*<\/div>\s*<div class="column">\s*<ul>/)
  })
})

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

describe('title', () => {
  it('marks the last title line and the lower headings', () => {
    const out = slide('<!-- align: left -->\n# a\n# b\n## c\n\ntext')
    expect(out).toContain('<h1>a</h1>')
    expect(out).toContain('<h1 data-title-end="">b</h1>')
    expect(out).toContain('<h2 data-sub="">c</h2>')
  })

  it('gives no bar to a slide that does not open with a heading', () => {
    expect(slide('text\n\n# a')).not.toContain('data-title-end')
  })
})

describe('column alignment', () => {
  const two = '<!-- column -->\na\n<!-- column -->\nb'

  it('takes valign from the page comment, beside the ratio', () => {
    for (const [value, css] of [['top', 'start'], ['center', 'center'], ['bottom', 'end']]) {
      expect(slide(`<!-- valign: ${value} -->\n${two}`)).toContain(`--valign:${css}`)
    }
    const both = slide(`<!-- columns: 3:6, valign: bottom -->\n${two}`)
    expect(both).toContain('--valign:end')
    expect(both).toContain('--columns:minmax(0, 3fr) minmax(0, 6fr)')
  })

  it('leaves the centered default for a missing or bad value', () => {
    expect(slide(two)).not.toContain('--valign')
    expect(slide(`<!-- valign: middle -->\n${two}`)).not.toContain('--valign')
  })
})

describe('playmode', () => {
  it('marks a "once" image only and hides the braces', () => {
    const out = slide('![a](https://x/a.gif){playmode: once, width: 50%}')
    expect(out).toContain('data-playmode="once"')
    expect(out).toContain('width:50%')
    expect(out).not.toContain('{')
    for (const md of ['![a](https://x/a.gif){playmode: auto}', '![a](https://x/a.gif){playmode: x}', '![a](https://x/a.gif)', 't {playmode: once}']) {
      const plain = slide(md)
      expect(plain).not.toContain('data-playmode')
      expect(plain).not.toContain('{')
    }
  })
})
