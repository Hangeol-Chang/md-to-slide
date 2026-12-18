import type { IncomingMessage } from 'node:http'
import { afterEach, expect, test, vi } from 'vitest'
import { local } from './docs.ts'

const req = (headers: Record<string, string>) => ({ headers }) as unknown as IncomingMessage

afterEach(() => vi.unstubAllEnvs())

test('an outside host gets in only with the configured proxy secret', () => {
  const outside = { host: 'example.com', 'x-proxy-secret': 'abc' }
  vi.stubEnv('PROXY_SECRET', '')
  expect(local(req(outside))).toBe(false)
  vi.stubEnv('PROXY_SECRET', 'abc')
  expect(local(req(outside))).toBe(true)
  expect(local(req({ ...outside, 'x-proxy-secret': 'abd' }))).toBe(false)
  expect(local(req({ host: 'example.com' }))).toBe(false)
})
