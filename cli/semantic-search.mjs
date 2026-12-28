import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { SearchAssetError, SearchEngine } from '../src/semantic/engine/search.ts'
import { legacySearch } from './legacy-search.mjs'

const SEARCH_PATH = 'semantic/search'

export async function encodeQuery(directory, text) {
  // Keep the default CLI independent of the website's optional WASM runtime.
  const { createTextEncoder } = await import('../src/semantic/encoder.ts').catch((error) => {
    if (error.code === 'ERR_MODULE_NOT_FOUND') throw new Error('Run npm ci at the repository root to enable --encoder')
    throw error
  })
  const model = await createTextEncoder(async (name) => new Response(await readFile(resolve(directory, name))))
  try {
    return await model.encode(text)
  } finally {
    await model.release()
  }
}

export async function searchAtlas(atlas, options) {
  const vector = options.encoder ? await encodeQuery(options.encoder, options.query) : undefined
  return searchIndex(atlas, options, vector)
}

export async function searchIndex(atlas, options, vector) {
  const base = new URL(SEARCH_PATH, atlas.assets.root).href
  const prefix = `${base}/`
  const engine = new SearchEngine((url, init) => {
    if (!url.startsWith(prefix)) throw new Error('Search asset outside the semantic index base')
    return atlas.assets.response(`${SEARCH_PATH}/${url.slice(prefix.length)}`, init)
  })
  const controller = new AbortController()
  const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120_000)])
  try {
    return await engine.search(
      {
        base,
        seq: 0,
        vector,
        query: options.query,
        style: options.style,
        subject: options.subject || undefined,
        similar: options.cell,
        limit: options.limit,
      },
      signal,
    )
  } catch (error) {
    if (!(error instanceof SearchAssetError && error.asset === 'manifest.json' && [404, 410].includes(error.status))) throw error
    if (options.command === 'similar' || options.style || options.subject || options.encoder) {
      const feature = options.encoder ? '--encoder' : options.command === 'similar' ? 'similar' : options.style ? '--style' : '--subject'
      throw new Error(`${feature} requires the semantic search index. Set --base to an atlas with ${SEARCH_PATH}/manifest.json.`)
    }
  } finally {
    controller.abort()
  }
  return legacySearch(atlas, options.query, options.limit)
}
