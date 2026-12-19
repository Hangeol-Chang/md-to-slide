import { mkdtemp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { request } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join, resolve } from 'node:path'
import { createServer, preview } from 'vite'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { docs } from '../../server/docs'
import { ACCENTS, PALETTES, parseDeck } from './deck'
import { createDoc, createMarkdown, deleteMarkdown, listMarkdown, openDoc, saveFont, saveImage } from './files'

const real = fetch
let root: string
let port: number
let close: () => Promise<void>
let madeAtStart = false
const at = (...parts: string[]) => join(root, 'docs', ...parts)

/** node:http keeps the path and headers exactly as given; fetch would normalise them. */
function raw(path: string, method = 'GET', headers: Record<string, string> = {}, at = port) {
  return new Promise<{ status: number; body: string; headers: Record<string, unknown> }>((done, fail) => {
    const req = request({ host: 'localhost', port: at, path, method, headers }, (res) => {
      let body = ''
      res.on('data', (chunk) => (body += chunk))
      res.on('end', () => done({ status: res.statusCode!, body, headers: res.headers }))
    })
    req.on('error', fail)
    req.end(method === 'PUT' ? 'evil' : undefined)
  })
}

const config = () => ({ root, configFile: false as const, logLevel: 'silent' as const, plugins: [docs()] })

beforeAll(async () => {
  // Same drive as the working directory: Vite resolves /@fs/ against it on Windows.
  root = await mkdtemp(resolve('node_modules', '.docs-test-'))
  const server = await createServer({ ...config(), server: { port: 0, cors: false, ws: false } })
  madeAtStart = (await stat(at())).isDirectory() // before any request
  await server.listen()
  port = (server.httpServer!.address() as AddressInfo).port
  close = () => server.close()
  vi.stubGlobal('fetch', (path: string, init?: RequestInit) => real(`http://localhost:${port}${path}`, init))
})

afterAll(async () => {
  vi.unstubAllGlobals()
  await close()
  await rm(root, { recursive: true, force: true })
})

beforeEach(async () => {
  await rm(at(), { recursive: true, force: true })
  await mkdir(at())
})

describe('list', () => {
  it('has docs/ as soon as the server starts', () => expect(madeAtStart).toBe(true))

  it('creates a missing docs/ and is empty', async () => {
    await rm(at(), { recursive: true })
    expect(await listMarkdown()).toEqual([])
    expect((await stat(at())).isDirectory()).toBe(true)
  })

  it('shows only top-level .md files, including ones added later', async () => {
    expect(await listMarkdown()).toEqual([])
    await mkdir(at('sub.md'))
    await writeFile(at('나.md'), '')
    await writeFile(at('가 #1%.md'), 'hi')
    await writeFile(at('note.txt'), '')
    expect(await listMarkdown()).toEqual(['가 #1%.md', '나.md'])
    expect((await openDoc('가 #1%.md')).text).toBe('hi')
  })
})

describe('images', () => {
  it('saves into images/ and never overwrites', async () => {
    const links = await Promise.all(['1', '2'].map((data) => saveImage(new File([data], 'image.png'))))
    expect(links.sort()).toEqual(['images/image-1.png', 'images/image.png'])
    const saved = await Promise.all((await readdir(at('images'))).map((name) => readFile(at('images', name), 'utf8')))
    expect(saved.sort()).toEqual(['1', '2'])
    const served = await raw('/docs/images/image.png')
    expect([served.status, served.headers['content-type']]).toEqual([200, 'image/png'])
  })

  it('makes a name that is safe in a markdown link', async () => {
    expect(await saveImage(new File(['1'], '화면 캡처 (2).PNG'))).toBe('images/화면-캡처-2.PNG')
  })
})

describe('save', () => {
  it.each([
    ['CRLF and BOM', '\uFEFF가\r\n나\r\n', '\uFEFF가\r\n다\r\n'],
    ['LF', '가\n나\n', '가\n다\n'],
  ])('keeps %s byte for byte', async (_, before, after) => {
    await writeFile(at('a.md'), before)
    const doc = await openDoc('a.md')
    expect(doc.text).toBe('가\n나\n')
    doc.set('가\n다\n')
    await doc.save()
    expect(await readFile(at('a.md'))).toEqual(Buffer.from(after))
    expect(doc.dirty()).toBe(false)
    expect(await readdir(at())).toEqual(['a.md'])
  })

  it('keeps the text and stays dirty when the server cannot be reached, then recovers', async () => {
    await writeFile(at('a.md'), 'old')
    const doc = await openDoc('a.md')
    doc.set('new')
    const up = fetch
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    await expect(doc.save()).rejects.toThrow('Failed to fetch')
    expect([doc.text, doc.dirty(), await readFile(at('a.md'), 'utf8')]).toEqual(['new', true, 'old'])
    vi.stubGlobal('fetch', up)
    await doc.save()
    expect(await readFile(at('a.md'), 'utf8')).toBe('new')
  })

  it('treats an edited sample as unsaved', async () => {
    const doc = createDoc('', 'sample')
    doc.set('edited')
    await doc.save()
    expect(doc.dirty()).toBe(true)
  })

  it('refuses to open a file that is not UTF-8 and leaves its bytes', async () => {
    const bytes = Buffer.from([0xc7, 0xd1])
    await writeFile(at('k.md'), bytes)
    await expect(openDoc('k.md')).rejects.toThrow()
    expect(await readFile(at('k.md'))).toEqual(bytes)
  })

  it('never overwrites an existing file with a new one', async () => {
    await writeFile(at('a.md'), 'keep')
    await expect(createMarkdown('a', 'dark')).rejects.toThrow('이미 있습니다')
    expect(await readFile(at('a.md'), 'utf8')).toBe('keep')
    expect(await createMarkdown('b', 'dark')).toBe('b.md')
    await expect(createMarkdown('../c', 'dark')).rejects.toThrow()
  })
})

describe('delete', () => {
  it('removes that document only, and reports a missing one', async () => {
    await writeFile(at('가 #1%.md'), '')
    await writeFile(at('b.md'), '')
    await deleteMarkdown('가 #1%.md')
    expect(await readdir(at())).toEqual(['b.md'])
    await expect(deleteMarkdown('없음.md')).rejects.toThrow('404')
  })

  it('does not bring the open document back, whether a save is pending or comes later', async () => {
    await writeFile(at('a.md'), 'old')
    const doc = await openDoc('a.md')
    doc.set('typed')
    const saving = doc.save()
    const removing = doc.remove()
    const queued = doc.save()
    await Promise.all([saving, removing, queued])
    doc.set('typed more')
    await doc.save()
    expect(await readdir(at())).toEqual([])
  })

  it('keeps saving the document when deleting it fails', async () => {
    await writeFile(at('a.md'), 'old')
    const doc = await openDoc('a.md')
    const up = fetch
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    await expect(doc.remove()).rejects.toThrow('Failed to fetch')
    vi.stubGlobal('fetch', up)
    doc.set('new')
    await doc.save()
    expect(await readFile(at('a.md'), 'utf8')).toBe('new')
  })

  it.each(['/docs/images/i.png', '/docs/images/n.md', '/docs/fonts/f.ttf', '/docs/x.html', '/docs/', '/docs/%2e%2e/outside.md'])(
    'rejects %s',
    async (path) => {
      await mkdir(at('images'))
      await mkdir(at('fonts'))
      const kept = [at('images', 'i.png'), at('images', 'n.md'), at('fonts', 'f.ttf'), at('x.html'), join(root, 'outside.md')]
      for (const file of kept) await writeFile(file, 'keep')
      expect((await raw(path, 'DELETE')).status).toBe(400)
      for (const file of kept) expect(await readFile(file, 'utf8')).toBe('keep')
    },
  )

  it('rejects another origin', async () => {
    await writeFile(at('a.md'), 'keep')
    expect((await raw('/docs/a.md', 'DELETE', { origin: 'http://evil.example' })).status).toBe(403)
    expect(await readFile(at('a.md'), 'utf8')).toBe('keep')
  })
})

describe('new file', () => {
  it.each(PALETTES)('starts with %s frontmatter that reads without warnings', async (theme) => {
    const name = await createMarkdown('#1 [draft].md', theme)
    const { meta, warnings } = parseDeck(await readFile(at(name), 'utf8'))
    expect(warnings).toEqual([])
    expect(meta).toEqual({ title: '#1 [draft]', theme, align: 'center', animation: 'float', transition: 'float', color: ACCENTS[theme] })
    const css = await readFile(resolve('src/styles/palettes.css'), 'utf8')
    expect(css).toMatch(new RegExp(`\\[data-palette='${theme}'\\][^}]*--accent: ${ACCENTS[theme]};`))
  })
})

describe('guard', () => {
  it.each([
    '/docs/../x.md',
    '/docs/%2e%2e/x.md',
    '/docs/%2E%2E%2Fx.md',
    '/docs/images/../../x.md',
    '/docs/images/..%5C..%5Cx.md',
    '/docs\\..\\x.md',
    '/docs/C:/x.md',
    '/docs/images/..%20/x.md',
    '/docs/%zz',
    '/docs/sub/x.md',
    '/docs/x.html',
  ])('rejects %s', async (path) => {
    expect((await raw(path, 'PUT')).status).toBe(400)
    expect(await readdir(at())).toEqual([])
    expect(await readdir(root)).not.toContain('x.md')
  })

  it.each<Record<string, string>>([
    { origin: 'http://evil.example' },
    { origin: 'http://localhost:1' },
    { origin: 'null' },
    { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' },
    { host: 'evil.example' },
  ])('rejects a foreign request %o', async (headers) => {
    await writeFile(at('a.md'), 'secret')
    for (const path of ['/docs/a.md', '/DOCS/a.md', '/%64ocs/a.md']) {
      const read = await raw(path, 'GET', headers)
      expect(read.status).toBe(403)
      expect(read.body).not.toContain('secret')
    }
    expect((await raw('/docs/a.md', 'PUT', headers)).status).toBe(403)
    expect(await readFile(at('a.md'), 'utf8')).toBe('secret')
  })

  it('allows the page itself and sends no CORS header', async () => {
    const own = { origin: `http://localhost:${port}`, 'sec-fetch-site': 'same-origin' }
    expect((await raw('/docs/a.md', 'PUT', own)).status).toBe(204)
    const read = await raw('/docs/a.md', 'GET', own)
    expect([read.status, read.body, read.headers['access-control-allow-origin']]).toEqual([200, 'evil', undefined])
  })

  it("keeps Vite's own file serving out of docs/", async () => {
    await writeFile(at('a.md'), 'secret')
    await writeFile(at('page.html'), 'secret')
    await mkdir(at('images'))
    await writeFile(at('images', 'i.png'), 'secret')
    await writeFile(join(root, 'open.txt'), 'open')
    const fs = `/@fs/${root.replaceAll('\\', '/').replace(/^\//, '')}`
    const foreign = { origin: 'http://evil.example' }
    // Control: /@fs works for this root, so a refusal below is the deny list.
    expect((await raw(`${fs}/open.txt`)).body).toBe('open')
    const prefixes = ['/./docs', '/x/../docs', '/%2e/docs', '/\\docs', '//docs', '/./DOCS', `${fs}/docs`, `${fs}/DOCS`, `${fs}/docs.`, `${fs}/docs%20`, `${fs}//docs`, '/./docs.']
    for (const prefix of prefixes) {
      for (const file of ['a.md', 'a.md?raw', 'a.md?import&raw', 'a.md?url&inline', 'images/i.png', 'images/i.png?raw', 'page.html']) {
        const { body } = await raw(`${prefix}/${file}`, 'GET', foreign)
        expect(body, `${prefix}/${file}`).not.toMatch(/secret|c2VjcmV0/)
      }
    }
    expect((await raw('/docs/a.md')).body).toBe('secret')
    expect((await raw('/docs/images/i.png')).body).toBe('secret')
  })

  it('works the same under vite preview', async () => {
    const server = await preview({ ...config(), preview: { port: 0, cors: false } })
    const at2 = (server.httpServer.address() as AddressInfo).port
    try {
      expect((await raw('/docs/p.md', 'PUT', {}, at2)).status).toBe(204)
      expect((await raw('/docs/p.md', 'GET', {}, at2)).body).toBe('evil')
      expect((await raw('/docs/p.md', 'GET', { origin: 'http://evil.example' }, at2)).status).toBe(403)
    } finally {
      await server.close()
    }
  })
})

describe('fonts', () => {
  it('saves into fonts/, never overwrites, and serves it as a font', async () => {
    expect(await saveFont(new File(['1'], 'My Font.ttf'))).toBe('My-Font.ttf')
    expect(await saveFont(new File(['2'], 'My Font.ttf'))).toBe('My-Font-1.ttf')
    expect(await readFile(at('fonts', 'My-Font.ttf'), 'utf8')).toBe('1')
    const served = await raw('/docs/fonts/My-Font.ttf')
    expect([served.status, served.headers['content-type']]).toEqual([200, 'font/ttf'])
  })

  it('refuses other files, in the page and on the server', async () => {
    await expect(saveFont(new File(['1'], 'a.txt'))).rejects.toThrow('ttf, otf, woff, woff2')
    expect((await raw('/docs/fonts/a.txt', 'PUT')).status).toBe(400)
    expect(await readdir(at())).toEqual([])
  })
})
