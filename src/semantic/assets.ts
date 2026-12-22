import { atlasFetch } from '../atlas'

export async function compressedAsset(path: string) {
  if (typeof DecompressionStream === 'function') {
    try {
      const compressed = await atlasFetch(`${path}.gzip`)
      if (compressed.ok && compressed.body) return await new Response(compressed.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    } catch {
      // A legacy or partially cached atlas may only have the uncompressed grid.
    }
  }
  const raw = await atlasFetch(path)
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
