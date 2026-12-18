import { describe, expect, it } from 'vitest'
import { createDoc, createMarkdown, openDoc, saveImage } from './files'

/** In-memory stand-in for the File System Access handles. */
type Fake = { handle: FileSystemDirectoryHandle; files: Map<string, unknown>; dirs: Map<string, Fake>; state: { fail: boolean } }

function fakeDir(initial: Record<string, string> = {}): Fake {
  const files = new Map<string, unknown>(Object.entries(initial))
  const dirs = new Map<string, Fake>()
  const state = { fail: false }
  const file = (name: string) => ({
    getFile: async () => new Blob([files.get(name) as string]),
    createWritable: async () => {
      let data: unknown
      return {
        write: async (d: unknown) => {
          if (state.fail) throw new Error('disk full')
          data = d
        },
        close: async () => void files.set(name, data),
        abort: async () => {},
      }
    },
  })
  const handle = {
    async getFileHandle(name: string, options?: { create?: boolean }) {
      if (!files.has(name)) {
        if (!options?.create) throw new DOMException('', 'NotFoundError')
        files.set(name, '')
      }
      return file(name)
    },
    async getDirectoryHandle(name: string) {
      if (!dirs.has(name)) dirs.set(name, fakeDir())
      return dirs.get(name)!.handle
    },
  } as unknown as FileSystemDirectoryHandle
  return { handle, files, dirs, state }
}

describe('R4 images', () => {
  it('saves into images/ and suffixes a taken name', async () => {
    const dir = fakeDir()
    const image = new File(['1'], 'image.png', { type: 'image/png' })
    const links = await Promise.all([saveImage(dir.handle, image), saveImage(dir.handle, image)])
    expect(links).toEqual(['images/image.png', 'images/image-1.png'])
    expect([...dir.dirs.get('images')!.files.keys()]).toEqual(['image.png', 'image-1.png'])
  })

  it('makes a name that is safe in a markdown link', async () => {
    const file = new File(['1'], '화면 캡처 (2).PNG', { type: 'image/png' })
    expect(await saveImage(fakeDir().handle, file)).toBe('images/화면-캡처-2.PNG')
  })
})

describe('R5 save', () => {
  it('writes the latest text and keeps CRLF', async () => {
    const dir = fakeDir({ 'a.md': 'x\r\ny' })
    const doc = await openDoc(dir.handle, 'a.md')
    expect(doc.text).toBe('x\ny')
    doc.set('x\nz')
    await doc.save()
    expect(dir.files.get('a.md')).toBe('x\r\nz')
    expect(doc.dirty()).toBe(false)
  })

  it('keeps the text and stays dirty when a write fails, then recovers', async () => {
    const dir = fakeDir({ 'a.md': 'old' })
    const doc = await openDoc(dir.handle, 'a.md')
    doc.set('new')
    dir.state.fail = true
    await expect(doc.save()).rejects.toThrow('disk full')
    expect([doc.text, doc.dirty(), dir.files.get('a.md')]).toEqual(['new', true, 'old'])
    dir.state.fail = false
    await doc.save()
    expect(dir.files.get('a.md')).toBe('new')
  })

  it('treats an edited sample as unsaved', async () => {
    const doc = createDoc('', 'sample')
    doc.set('edited')
    await doc.save()
    expect(doc.dirty()).toBe(true)
  })

  it('refuses to open a file that is not UTF-8', async () => {
    const dir = fakeDir()
    dir.files.set('k.md', new Uint8Array([0xc7, 0xd1]))
    await expect(openDoc(dir.handle, 'k.md')).rejects.toThrow()
  })

  it('never overwrites an existing file with a new one', async () => {
    const dir = fakeDir({ 'a.md': 'keep' })
    await expect(createMarkdown(dir.handle, 'a')).rejects.toThrow()
    expect(dir.files.get('a.md')).toBe('keep')
    expect(await createMarkdown(dir.handle, 'b')).toBe('b.md')
  })
})
