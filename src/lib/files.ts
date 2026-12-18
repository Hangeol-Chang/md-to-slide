/** Documents and images live in docs/, served at /docs/ by server/docs.ts. */
const url = (path: string) => `/docs/${path.split('/').map(encodeURIComponent).join('/')}`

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

export interface Doc {
  readonly name: string
  readonly text: string
  set(text: string): void
  dirty(): boolean
  /** Writes the latest text. Calls run one after another. */
  save(): Promise<void>
}

/** Without a name (the sample deck) there is nowhere to save, so an edit stays dirty. */
export function createDoc(name: string, initial: string, eol = '\n', bom = ''): Doc {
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
          if (!name || text === saved) return
          const writing = text
          await request(name, { method: 'PUT', body: bom + writing.replace(/\n/g, eol) })
          saved = writing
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

export async function createMarkdown(input: string): Promise<string> {
  const name = /\.md$/i.test(input.trim()) ? input.trim() : `${input.trim()}.md`
  if (/[\\/:*?"<>|]/.test(name) || name.startsWith('.')) throw new Error('파일 이름에 쓸 수 없는 문자가 있습니다.')
  if (!(await create(name, ''))) throw new Error(`${name} 파일이 이미 있습니다.`)
  return name
}

/** Saves into images/ under a free name and returns the relative link. */
export async function saveImage(file: File): Promise<string> {
  const dot = file.name.lastIndexOf('.')
  const clean = (s: string) => s.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '')
  const stem = clean(dot > 0 ? file.name.slice(0, dot) : file.name) || 'image'
  const ext = clean(dot > 0 ? file.name.slice(dot + 1) : (file.type.split('/')[1] ?? '')) || 'png'
  let name = `${stem}.${ext}`
  for (let n = 1; !(await create(`images/${name}`, file)); n++) name = `${stem}-${n}.${ext}`
  return `images/${name}`
}
