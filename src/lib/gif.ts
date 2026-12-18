/**
 * A copy of a GIF without its loop extension, so a browser plays it once and holds the last frame.
 * Undefined when the bytes are not a GIF or are cut off.
 */
export function playOnce(bytes: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> | undefined {
  const text = (from: number, length: number) => String.fromCharCode(...bytes.subarray(from, from + length))
  if (!/^GIF8[79]a$/.test(text(0, 6))) return
  const table = (flags: number) => (flags & 0x80 ? 3 * (2 << (flags & 7)) : 0)
  // Past a chain of "length, data" sub-blocks and its closing zero.
  const skip = (at: number) => {
    while (bytes[at]) at += bytes[at] + 1
    return at + 1
  }
  const loops: [number, number][] = []
  let at = 13 + table(bytes[10])
  while (at < bytes.length && bytes[at] !== 0x3b) {
    const start = at
    if (bytes[at] === 0x21) {
      at = skip(at + 2)
      if (bytes[start + 1] === 0xff && /^(NETSCAPE2\.0|ANIMEXTS1\.0)$/.test(text(start + 3, 11))) loops.push([start, at])
    } else if (bytes[at] === 0x2c) {
      at = skip(at + 11 + table(bytes[at + 9]))
    } else return
  }
  const out = bytes.slice()
  let length = 0
  let from = 0
  for (const [start, end] of [...loops, [bytes.length, bytes.length]]) {
    out.set(bytes.subarray(from, start), length)
    length += start - from
    from = end
  }
  return out.slice(0, length)
}

const blobs = new Map<string, Promise<Blob | undefined>>()

/** The play-once copy of the GIF at "url", or undefined when it cannot be read or is not a GIF. */
export function onceBlob(url: string) {
  let blob = blobs.get(url)
  if (!blob) {
    blob = fetch(url)
      .then(async (response) => {
        const bytes = response.ok ? playOnce(new Uint8Array(await response.arrayBuffer())) : undefined
        return bytes && new Blob([bytes], { type: 'image/gif' })
      })
      .catch(() => undefined)
    blobs.set(url, blob)
    // A failure is tried again next time.
    void blob.then((result) => result || blobs.delete(url))
  }
  return blob
}
