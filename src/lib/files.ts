export async function listMarkdown(dir: FileSystemDirectoryHandle): Promise<string[]> {
  const names: string[] = []
  for await (const entry of dir.values()) {
    if (entry.kind === 'file' && /\.md$/i.test(entry.name)) names.push(entry.name)
  }
  return names.sort((a, b) => a.localeCompare(b, 'ko'))
}

async function write(handle: FileSystemFileHandle, data: string | Blob) {
  const writable = await handle.createWritable()
  try {
    await writable.write(data)
    await writable.close()
  } catch (error) {
    await writable.abort().catch(() => {})
    throw error
  }
}

export interface Doc {
  readonly name: string
  readonly text: string
  set(text: string): void
  dirty(): boolean
  /** Writes the latest text. Calls run one after another. */
  save(): Promise<void>
}

/** Without a handle (the sample deck) there is nowhere to save, so an edit stays dirty. */
export function createDoc(name: string, initial: string, handle?: FileSystemFileHandle, eol = '\n'): Doc {
  let text = initial
  let saved = initial
  let queue: Promise<void> = Promise.resolve()
  return {
    name,
    get text() {
      return text
    },
    set(next) {
      text = next
    },
    dirty: () => text !== saved,
    save() {
      queue = queue
        .catch(() => {})
        .then(async () => {
          if (!handle || text === saved) return
          const writing = text
          await write(handle, writing.replace(/\n/g, eol))
          saved = writing
        })
      return queue
    },
  }
}

export async function openDoc(dir: FileSystemDirectoryHandle, name: string): Promise<Doc> {
  const handle = await dir.getFileHandle(name)
  const bytes = await (await handle.getFile()).arrayBuffer()
  // fatal: saving a mis-decoded file (e.g. CP949) would destroy it, so refuse to open it.
  const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  return createDoc(name, raw.replace(/\r\n?/g, '\n'), handle, eol)
}

async function exists(dir: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try {
    await dir.getFileHandle(name)
    return true
  } catch (error) {
    const kind = (error as DOMException).name
    if (kind === 'NotFoundError') return false
    if (kind === 'TypeMismatchError') return true // a folder has the name
    throw error
  }
}

export async function createMarkdown(dir: FileSystemDirectoryHandle, input: string): Promise<string> {
  const name = /\.md$/i.test(input.trim()) ? input.trim() : `${input.trim()}.md`
  if (/[\\/:*?"<>|]/.test(name) || name.startsWith('.')) throw new Error('파일 이름에 쓸 수 없는 문자가 있습니다.')
  if (await exists(dir, name)) throw new Error(`${name} 파일이 이미 있습니다.`)
  await write(await dir.getFileHandle(name, { create: true }), '')
  return name
}

let imageQueue: Promise<unknown> = Promise.resolve()

/** Saves into images/ under a free name and returns the relative link. */
export function saveImage(dir: FileSystemDirectoryHandle, file: File): Promise<string> {
  // Queued so two quick pastes cannot pick the same free name.
  const result = imageQueue.then(async () => {
    const images = await dir.getDirectoryHandle('images', { create: true })
    const dot = file.name.lastIndexOf('.')
    const clean = (s: string) => s.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '')
    const stem = clean(dot > 0 ? file.name.slice(0, dot) : file.name) || 'image'
    const ext = clean(dot > 0 ? file.name.slice(dot + 1) : (file.type.split('/')[1] ?? '')) || 'png'
    let name = `${stem}.${ext}`
    for (let n = 1; await exists(images, name); n++) name = `${stem}-${n}.${ext}`
    await write(await images.getFileHandle(name, { create: true }), file)
    return `images/${name}`
  })
  imageQueue = result.catch(() => {})
  return result
}

export interface ImageSource {
  /** A URL the browser can show, or undefined when the file cannot be read. */
  resolve(src: string): Promise<string | undefined>
  dispose(): void
}

export function imageSource(dir: FileSystemDirectoryHandle): ImageSource {
  const cache = new Map<string, Promise<string | undefined>>()
  async function load(src: string) {
    const parts = decodeURIComponent(src)
      .split('/')
      .filter((part) => part && part !== '.')
    const file = parts.pop()!
    let folder = dir
    for (const part of parts) folder = await folder.getDirectoryHandle(part)
    return URL.createObjectURL(await (await folder.getFileHandle(file)).getFile())
  }
  return {
    resolve(src) {
      let url = cache.get(src)
      if (!url) {
        url = load(src).catch(() => {
          cache.delete(src)
          return undefined
        })
        cache.set(src, url)
      }
      return url
    },
    dispose() {
      for (const url of cache.values()) void url.then((u) => u && URL.revokeObjectURL(u))
      cache.clear()
    },
  }
}
