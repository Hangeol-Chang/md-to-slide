import { randomUUID, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { mkdir, readdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, extname, join, resolve } from 'node:path'
import { normalizePath, type Connect, type Plugin } from 'vite'

const TYPES: Record<string, string> = {
  '.md': 'text/markdown; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

// Localhost names only: Vite's host check lets more through with server.allowedHosts or https.
export function local({ headers }: IncomingMessage) {
  // A reverse proxy that already authenticated the user sends PROXY_SECRET. Off when unset.
  const secret = process.env.PROXY_SECRET
  const given = headers['x-proxy-secret']
  if (secret && typeof given === 'string' && given.length === secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(secret))) return true
  const { host = '', origin } = headers
  const site = headers['sec-fetch-site']
  return (
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) &&
    (origin === undefined || origin === `http://${host}` || origin === `https://${host}`) &&
    (site === undefined || site === 'same-origin' || site === 'none')
  )
}

function send(res: ServerResponse, status: number, body: string | Buffer = '', type = 'text/plain; charset=utf-8') {
  res.statusCode = status
  res.setHeader('Content-Type', type)
  res.setHeader('Cache-Control', 'no-store')
  // An SVG opened directly must not run scripts with this origin.
  res.setHeader('Content-Security-Policy', 'sandbox')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.end(body)
}

/** `parts` is the decoded path under /docs/, already checked. */
async function handle(root: string, parts: string[], req: IncomingMessage, res: ServerResponse) {
  const path = join(root, ...parts)
  if (req.method === 'GET') {
    if (parts.length) return send(res, 200, await readFile(path), TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream')
    await mkdir(root, { recursive: true })
    const names = (await readdir(root, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && /\.md$/i.test(entry.name))
      .map((entry) => entry.name)
    return send(res, 200, JSON.stringify(names), 'application/json')
  }
  if (req.method === 'DELETE') {
    // Documents only: images and fonts may be shared with other documents.
    if (parts.length !== 1 || !/\.md$/i.test(parts[0])) return send(res, 400)
    await unlink(path)
    return send(res, 204)
  }
  if (req.method !== 'PUT') return send(res, 405)
  const [first, second] = parts
  const writable =
    (parts.length === 1 && /\.md$/i.test(first)) ||
    (parts.length === 2 && (first === 'images' || (first === 'fonts' && /\.(ttf|otf|woff2?)$/i.test(second))))
  if (!writable) return send(res, 400)

  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk)
  if (!req.complete) return send(res, 400) // a cut-off upload must not replace a document
  const body = Buffer.concat(chunks)
  await mkdir(dirname(path), { recursive: true })

  if (req.headers['if-none-match'] === '*') {
    try {
      await writeFile(path, body, { flag: 'wx' })
    } catch (error) {
      const { code } = error as NodeJS.ErrnoException
      if (code === 'EEXIST' || code === 'EISDIR') return send(res, 412)
      await rm(path, { force: true }) // half-written new file
      throw error
    }
    return send(res, 201)
  }
  // Temp file and rename, so a crash cannot truncate a document.
  const temp = join(root, `.tmp-${randomUUID()}`)
  try {
    await writeFile(temp, body)
    await rename(temp, path)
  } finally {
    await rm(temp, { force: true })
  }
  send(res, 204)
}

function middleware(root: string, base: string): Connect.NextHandleFunction {
  mkdirSync(root, { recursive: true })
  return (req, res, next) => {
    let raw = req.url!.split('?')[0]
    if (base !== '/' && raw.startsWith(base)) raw = raw.slice(base.length - 1) // /slides/docs/x -> /docs/x
    let path: string | undefined
    try {
      path = decodeURIComponent(raw)
    } catch {}
    // Any casing or encoding of /docs must pass the guard: Vite's static serving would answer it too.
    if (!/^\/docs($|[/\\])/i.test(path ?? raw)) return next()
    if (!local(req)) return send(res, 403)
    if (path === undefined) return send(res, 400)
    const rest = path.slice('/docs/'.length)
    const parts = rest ? rest.split('/') : []
    // Windows drops trailing dots and spaces, so ".. " would climb too.
    if (parts.some((part) => !part || /[\\:\0]|[. ]$/.test(part))) return send(res, 400)
    handle(root, parts, req, res).catch((error: NodeJS.ErrnoException) => {
      if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code ?? '')) send(res, 404)
      else send(res, 500, error.message)
    })
  }
}

/**
 * Vite's own file serving (/@fs, /./docs, ?raw ...) skips the guard, so it must refuse docs/.
 * Setting deny replaces Vite's defaults, hence the copy.
 */
function deny(root: string) {
  const path = normalizePath(resolve(root, 'docs')).replace(/[()[\]{}*?!+@|]/g, '\\$&')
  return ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', `${path}/**`]
}

/** Serves <root>/docs at /docs/ under both `vite` and `vite preview`. */
export function docs(): Plugin {
  return {
    name: 'docs',
    config: ({ root = process.cwd() }) => ({ server: { fs: { deny: deny(root) } } }),
    configureServer(server) {
      server.middlewares.use(middleware(join(server.config.root, 'docs'), server.config.base))
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware(join(server.config.root, 'docs'), server.config.base))
    },
  }
}
