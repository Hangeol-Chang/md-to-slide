import { ACCENTS, type Palette } from './deck'

/** Documents and images live in docs/, served at /docs/ by server/docs.ts. */
const url = (path: string) => `${import.meta.env.BASE_URL}docs/${path.split('/').map(encodeURIComponent).join('/')}`

async function request(path: string, init?: RequestInit): Promise<Response> {
  const response = await fetch(url(path), init)
  if (!response.ok) throw new Error(`서버 오류 ${response.status}`)
  return response
}

/** False when the name is taken. */
async function create(path: string, body: string | Blob): Promise<boolean> {
  const response = await fetch(url(path), { method: 'PUT', headers: { 'If-None-Match': '*' }, body })
  if (response.status === 412) return false
  if (!response.ok) throw new Error(`서버 오류 ${response.status}`)
  return true
}

export async function listMarkdown(): Promise<string[]> {
  const names: string[] = await (await request('')).json()
  return names.sort((a, b) => a.localeCompare(b, 'ko'))
}

export async function deleteMarkdown(name: string): Promise<void> {
  await request(name, { method: 'DELETE' })
}

export interface Doc {
  readonly name: string
  readonly text: string
  set(text: string): void
  dirty(): boolean
  /** Writes the latest text. Calls run one after another. */
  save(): Promise<void>
  /** Deletes the file after any write in flight. Later saves do nothing. */
  remove(): Promise<void>
}

/** Without a name (the sample deck) there is nowhere to save, so an edit stays dirty. */
export function createDoc(name: string, initial: string, eol = '\n', bom = ''): Doc {
  let text = initial
  let saved = initial
  let queue: Promise<void> = Promise.resolve()
  let removed = false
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
          if (!name || removed || text === saved) return
          const writing = text
          await request(name, { method: 'PUT', body: bom + writing.replace(/\n/g, eol) })
          saved = writing
        })
      return queue
    },
    remove() {
      queue = queue
        .catch(() => {})
        .then(async () => {
          await deleteMarkdown(name)
          removed = true
        })
      return queue
    },
  }
}

export async function openDoc(name: string): Promise<Doc> {
  const bytes = await (await request(name)).arrayBuffer()
  // fatal: saving a mis-decoded file (e.g. CP949) would destroy it, so refuse to open it.
  const decoded = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  const bom = decoded.startsWith('\uFEFF') ? '\uFEFF' : ''
  const raw = decoded.slice(bom.length)
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  return createDoc(name, raw.replace(/\r\n?/g, '\n'), eol, bom)
}

export async function createMarkdown(input: string, theme: Palette): Promise<string> {
  const name = /\.md$/i.test(input.trim()) ? input.trim() : `${input.trim()}.md`
  if (/[\\/:*?"<>|]/.test(name) || name.startsWith('.')) throw new Error('파일 이름에 쓸 수 없는 문자가 있습니다.')
  // A JSON string is valid YAML, so "#" or "[" in a name stays part of the title.
  const front = `---\ntitle: ${JSON.stringify(name.slice(0, -3))}\ntheme: ${theme}\nalign: center\nanimation: float\ntransition: float\ncolor: "${ACCENTS[theme]}"\n---\n`
  if (!(await create(name, front))) throw new Error(`${name} 파일이 이미 있습니다.`)
  return name
}

/** Saves under a free name in the folder and returns that name. */
async function saveAsset(folder: string, file: File, stemFallback: string, extFallback: string): Promise<string> {
  const dot = file.name.lastIndexOf('.')
  const clean = (s: string) => s.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '')
  const stem = clean(dot > 0 ? file.name.slice(0, dot) : file.name) || stemFallback
  const ext = clean(dot > 0 ? file.name.slice(dot + 1) : '') || extFallback
  let name = `${stem}.${ext}`
  for (let n = 1; !(await create(`${folder}/${name}`, file)); n++) name = `${stem}-${n}.${ext}`
  return name
}

/** Saves into images/ and returns the relative link. */
export async function saveImage(file: File): Promise<string> {
  return `images/${await saveAsset('images', file, 'image', file.type.split('/')[1] || 'png')}`
}

export const FONT_FILE = /^[^\\/:*?"<>|]+\.(ttf|otf|woff2?)$/i

/** Saves into fonts/ and returns the name to write after "font:". */
export async function saveFont(file: File): Promise<string> {
  if (!FONT_FILE.test(file.name)) throw new Error(`${file.name}: ttf, otf, woff, woff2 파일만 추가할 수 있습니다.`)
  return saveAsset('fonts', file, 'font', 'ttf')
}

const loaded = new Set<string>()

/** Registers docs/fonts/<name> under its file name. False when it cannot be used; a later call retries. */
export async function loadFont(name: string): Promise<boolean> {
  if (loaded.has(name)) return true
  if (!FONT_FILE.test(name)) return false
  try {
    document.fonts.add(await new FontFace(name, `url("${url(`fonts/${name}`)}")`).load())
  } catch {
    return false
  }
  loaded.add(name)
  return true
}
