import { atlasFetch } from '../atlas'

export async function compressedAsset(path: string, init?: RequestInit) {
  if (typeof DecompressionStream === 'function') {
    // A dropped or stalled transfer throws from here. The raw file is several times larger, so it is
    // no remedy for a bad connection, only for an atlas that has no compressed copy.
    const packed = await atlasFetch(`${path}.gzip`, init)
    if (packed.status === 429 || packed.status >= 500) throw new Error(`Unavailable: ${path}`)
    // A static host may answer a missing file with its HTML entry.
    if (packed.ok && !packed.headers.get('content-type')?.startsWith('text/html')) {
      const buffer = await packed.arrayBuffer()
      const [first, second] = new Uint8Array(buffer)
      // Some hosts mark the file as encoded, and the browser has already unpacked it.
      if (first !== 0x1f || second !== 0x8b) return buffer
      try {
        return await new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
      } catch {
        // A damaged copy. The raw file may still be sound.
      }
    }
  }
  const raw = await atlasFetch(path, init)
  if (!raw.ok) throw new Error(`Missing ${path}`)
  return raw.arrayBuffer()
}

async function readStyles() {
  const [metadata, buffer] = await Promise.all([
    atlasFetch('semantic/styles/metadata.json').then((r) => r.json()),
    compressedAsset('semantic/styles/labels.bin'),
  ])
  if (!Array.isArray(metadata.styles) || metadata.styles.length > 32 || metadata.count * 4 !== buffer.byteLength || metadata.order !== 'original-dataset-id')
    throw new Error('Invalid style index')
  return { names: metadata.styles as string[], labels: new Uint32Array(buffer) }
}
let suggestions: ReturnType<typeof readStyles> | undefined
export async function suggestedStyles(id: number) {
  try {
    suggestions ??= readStyles()
    const { names, labels } = await suggestions
    return names.filter((_, i) => labels[id] & (1 << i))
  } catch {
    // A standalone map or legacy atlas may omit the optional recommendations.
    suggestions = undefined
    return []
  }
}
