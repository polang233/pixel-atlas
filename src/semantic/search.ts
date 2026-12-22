import { atlasUrl, loadIndex } from '../atlas'
import { subjectTerms } from '../search-zh'
import { correctQuery } from './correction'
import { exactSubject, normalizeTerm } from './engine/query'
import type { SearchHit, SearchRequest, SearchResponse } from './engine/search'
import { deleteModel, downloadFiles, hasModel, modelNames, readModel, saveModel } from './model-cache'
import { quickHits, quickSubject, relatedSubject } from './quick'

/** Milliseconds a precomputed result may take before the full engine is asked instead. */
const QUICK_WAIT = 2500
/** A warm engine usually answers within this time, so a preview would only flicker. */
const PREVIEW_DELAY = 250
const pause = (ms: number) => new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), ms))

export type Filters = Pick<SearchRequest, 'query' | 'style' | 'subject' | 'similar' | 'parts' | 'explore'>
export const active = (f: Filters) => !!(f.query || f.subject || f.style || f.similar !== undefined)
export function readFilters(params: URLSearchParams, styles: string[]): Filters {
  const get = (key: string) => params.get(key)?.trim().slice(0, 180) ?? ''
  const style = get('style')
  const id = get('similar')
  const similar = /^\d{1,9}$/.test(id) ? Number(id) : undefined
  return {
    query: similar === undefined ? get('q') : '',
    style: styles.includes(style) ? style : '',
    subject: similar === undefined ? get('subject') || undefined : undefined,
    similar,
    explore: params.get('mode') === 'explore',
  }
}

export function searchParams(filters: Filters) {
  const p = new URLSearchParams()
  if (filters.query) p.set('q', filters.query)
  if (filters.style) p.set('style', filters.style)
  if (filters.parts) p.set('kit', '1')
  if (filters.explore) p.set('mode', 'explore')
  if (filters.subject) p.set('subject', filters.subject)
  if (filters.similar !== undefined) p.set('similar', String(filters.similar))
  return p
}

const subjectAliases = new Map(subjectTerms.map(([zh, en]) => [normalizeTerm(zh), normalizeTerm(en)]))

// The atlas postings contain subjects and cells. Style ranking and kits need semantic assets.
async function fallback(filters: Filters, limit: number): Promise<{ hits: SearchHit[]; method: Method }> {
  if (filters.style || filters.parts?.length || filters.similar !== undefined) return { hits: [], method: 'error' }
  const text = filters.subject ?? filters.query
  const idx = await loadIndex()
  const names = idx.subjects.map(([name]) => name)
  const match = exactSubject(names, text, subjectAliases)
  const fullQuery = !filters.subject || !filters.query.trim() || exactSubject(names, filters.query, subjectAliases) === match
  const exact = match >= 0 && !filters.explore && fullQuery
  const words = normalizeTerm(text).split(' ')
  const subjects = match >= 0 ? [match] : []
  if (!exact && !filters.subject && words[0]) {
    for (const [i, name] of names.entries()) {
      if (i !== match && words.every((word) => normalizeTerm(name).split(' ').includes(word))) subjects.push(i)
    }
  }

  const hits: SearchHit[] = []
  for (const i of subjects) {
    for (let n = idx.offsets[i]; n < idx.offsets[i + 1] && hits.length < limit; n++) {
      hits.push({ cell: idx.cells[n], subject: names[i], score: 0 })
    }
    if (hits.length === limit) break
  }
  return { hits, method: hits.length ? (exact ? 'exact' : 'fallback') : 'error' }
}

/** `preview` shows the main subject of a description until the search itself has an answer. */
export type Method = 'vocabulary' | 'encoder' | 'fallback' | 'error' | 'exact' | 'preview'
/** `correction` is the spelling that was searched, when it differs from the query. */
type Response = (hits: SearchHit[], method: Method, correction?: string) => void
interface RunOptions {
  /** Stop at the small vocabulary index, without the model or the full subject index. */
  quick?: boolean
  /** Search the query as typed. */
  literal?: boolean
  /** Accept a `preview` before the first answer. */
  previews?: boolean
}
type ModelKind = 'v3' | 'custom'
interface EncoderResponse {
  seq: number
  vector?: Float32Array
  model?: ModelKind
}

function requestWorker<T extends { seq: number }>(worker: Worker, request: { seq: number }, signal: AbortSignal): Promise<T> {
  const listeners = new AbortController()
  return new Promise<T>((resolve, reject) => {
    signal.throwIfAborted()
    const options = { signal: listeners.signal }
    signal.addEventListener('abort', () => reject(signal.reason), options)
    worker.addEventListener('error', () => reject(new Error('Worker failed')), options)
    worker.addEventListener('messageerror', () => reject(new Error('Invalid worker response')), options)
    worker.addEventListener(
      'message',
      ({ data }: MessageEvent<T>) => {
        if (data.seq === request.seq) resolve(data)
      },
      options,
    )
    worker.postMessage(request)
  }).finally(() => listeners.abort())
}

export function createSearch(onEncoderFailure: () => void) {
  const base = new URL(atlasUrl('semantic/search'), location.href).href
  const modelBase = import.meta.env.VITE_ENCODER_BASE?.trim().replace(/\/+$/, '')
  let seq = 0
  let engine: Worker | undefined
  let encoder: { worker: Worker; lifetime: AbortController; source: 'manual' | 'cache' | 'preview' } | undefined
  let candidateLoad: AbortController | undefined
  let current: AbortController | undefined

  const createEncoder = () => new Worker(new URL('./encoder.worker.ts', import.meta.url), { type: 'module' })
  const closeEncoder = () => {
    encoder?.lifetime.abort()
    encoder?.worker.terminate()
    encoder = undefined
  }
  let loading: AbortController | undefined
  let pending: Promise<void> | undefined
  let cached: boolean | undefined
  let unavailable = false
  let failed = false
  let revision = 0
  const events = new EventTarget()
  const changed = () => events.dispatchEvent(new Event('change'))

  function cancelCacheLoad() {
    loading?.abort()
    loading = undefined
    pending = undefined
  }

  function stopCache() {
    cancelCacheLoad()
    if (encoder?.source === 'cache') closeEncoder()
  }

  function install(worker: Worker, source: 'manual' | 'cache') {
    closeEncoder()
    encoder = { worker, lifetime: new AbortController(), source }
  }

  const unload = () => {
    candidateLoad?.abort()
    cancelCacheLoad()
    closeEncoder()
    changed()
  }

  async function probe(files: File[], signal: AbortSignal, requireV3: boolean) {
    signal.throwIfAborted()
    const worker = createEncoder()
    try {
      const request = { seq: 0, files, text: 'slime', requireV3 }
      const timeout = AbortSignal.any([signal, AbortSignal.timeout(120000)])
      const { vector, model } = await requestWorker<EncoderResponse>(worker, request, timeout)
      timeout.throwIfAborted()
      if (!vector || !model || (requireV3 && model !== 'v3')) throw new Error('Model rejected')
      return { worker, model }
    } catch (error) {
      worker.terminate()
      throw error
    }
  }

  async function useFiles(input: File[]): Promise<ModelKind> {
    const files = input.filter((file) => modelNames.includes(file.name))
    if (files.length !== modelNames.length || new Set(files.map((f) => f.name)).size !== modelNames.length) throw new Error('Select all five model files')
    candidateLoad?.abort()
    const load = new AbortController()
    candidateLoad = load
    try {
      const { worker, model } = await probe(files, load.signal, false)
      if (load.signal.aborted) worker.terminate()
      load.signal.throwIfAborted()
      cancelCacheLoad()
      install(worker, 'manual')
      changed()
      return model
    } finally {
      if (candidateLoad === load) candidateLoad = undefined
    }
  }

  // Only inspect the key until a text query needs the encoder.
  async function refreshCache() {
    const version = ++revision
    const exists = await hasModel().catch(() => undefined)
    if (version !== revision) return
    const blocked = exists === undefined
    if (exists !== cached || unavailable !== blocked) {
      unavailable = blocked
      cached = exists
      failed = false
      if (!exists) stopCache()
      changed()
    }
  }

  let channel: BroadcastChannel | undefined
  try {
    channel = new BroadcastChannel('pixel-atlas-v3')
    channel.onmessage = () => void refreshCache()
  } catch {
    // Restricted contexts may only support refresh on focus.
  }
  window.addEventListener('focus', refreshCache)
  window.addEventListener('pageshow', refreshCache)

  function commitCache(exists: boolean) {
    revision++
    unavailable = false
    cached = exists
    failed = false
    if (!exists) stopCache()
    changed()
    channel?.postMessage(null)
  }

  async function download(signal: AbortSignal, progress: (bytes: number) => void) {
    const files = await downloadFiles(AbortSignal.any([signal, AbortSignal.timeout(600000)]), progress)
    const { worker } = await probe(files, signal, true)
    try {
      await saveModel(files, signal)
    } catch (error) {
      worker.terminate()
      throw error
    }
    if (encoder?.source === 'manual') worker.terminate()
    else {
      cancelCacheLoad()
      install(worker, 'cache')
    }
    commitCache(true)
  }

  async function removeCache() {
    await deleteModel()
    commitCache(false)
  }

  async function loadCache(load: AbortController) {
    try {
      const files = await readModel()
      if (!files) {
        if (!load.signal.aborted) cached = false
        return
      }
      const { worker } = await probe(files, load.signal, true)
      if (load.signal.aborted) worker.terminate()
      else install(worker, 'cache')
    } catch {
      if (!load.signal.aborted) failed = true
    } finally {
      if (loading === load) {
        loading = undefined
        pending = undefined
        changed()
      }
    }
  }

  const cacheState = () => ({ cached, unavailable, failed, loading: !!loading, source: encoder?.source })
  function watchCache(listener: () => void) {
    events.addEventListener('change', listener)
    void refreshCache()
    return () => events.removeEventListener('change', listener)
  }

  const reset = () => current?.abort()

  async function retrieve(request: SearchRequest, signal: AbortSignal) {
    let worker: Worker | undefined
    try {
      signal.throwIfAborted()
      worker = engine ??= new Worker(new URL('./engine/search.worker.ts', import.meta.url), { type: 'module' })
      return await requestWorker<SearchResponse>(worker, request, signal)
    } catch {
      if (!signal.aborted && worker && engine === worker) {
        worker.terminate()
        engine = undefined
      }
      return undefined
    }
  }

  async function encode(filters: Filters, id: number, signal: AbortSignal) {
    if (!filters.query.trim() || filters.similar !== undefined || filters.parts?.length) return
    if (encoder?.source !== 'manual' && !unavailable && (cached === undefined || !channel)) await refreshCache()
    if (signal.aborted || (!encoder && !modelBase && (!cached || failed))) return
    await new Promise<void>((resolve) => window.setTimeout(resolve, 180))
    if (signal.aborted) return
    if (cached && !failed && (!encoder || encoder.source === 'preview')) {
      // Share initialization across rapid edits without sharing query results.
      if (!pending) {
        loading = new AbortController()
        pending = loadCache(loading)
        changed()
      }
      await pending
    }
    if (signal.aborted || (!encoder && !modelBase)) return
    let selected: typeof encoder
    try {
      selected = encoder ??= { worker: createEncoder(), lifetime: new AbortController(), source: 'preview' }
      const encoderSignal = AbortSignal.any([signal, selected.lifetime.signal, AbortSignal.timeout(120000)])
      const request = { seq: id, base: selected.source === 'preview' ? new URL(modelBase, location.href).href : undefined, text: filters.query }
      const result = await requestWorker<EncoderResponse>(selected.worker, request, encoderSignal)
      if (!result.vector) throw new Error('Encoder failed')
      if (!encoderSignal.aborted && result.vector) return { vector: result.vector, lifetime: selected.lifetime.signal }
    } catch {
      if (!signal.aborted && selected && encoder === selected) {
        if (selected.source === 'cache') failed = true
        closeEncoder()
        onEncoderFailure()
        changed()
      }
    }
  }

  function run(input: Filters, receive: Response, { quick = false, literal = false, previews = false }: RunOptions = {}) {
    reset()
    const controller = new AbortController()
    current = controller
    const { signal } = controller
    const id = ++seq
    const correction = literal || input.parts?.length || input.similar !== undefined ? undefined : correctQuery(input.query)
    const filters = correction ? { ...input, query: correction } : input
    const request = { ...filters, explore: filters.explore === true, base, seq: id * 2, limit: 96, preview: true }
    const deliver = (hits: SearchHit[], method: Method) => {
      if (!signal.aborted) receive(hits, method, correction)
    }

    void (async () => {
      const subject = quickSubject(filters)
      if (subject >= 0) {
        // The worker only drops an abandoned search when another arrives. An empty one frees the connection.
        engine?.postMessage({ ...request, seq: request.seq - 1, query: '', subject: undefined, limit: 0 })
        const hits = await Promise.race([quickHits(subject), pause(QUICK_WAIT)])
        if (signal.aborted) return
        if (hits) {
          deliver(hits, 'exact')
          controller.abort()
          return
        }
      }

      const vocabulary = retrieve(request, signal)
      const related = previews && subject < 0 ? relatedSubject(filters) : -1
      if (related >= 0) {
        let answered = false
        void vocabulary.then(() => {
          answered = true
        })
        void pause(PREVIEW_DELAY).then(async () => {
          if (answered || signal.aborted) return
          const hits = await quickHits(related)
          if (hits && !answered) deliver(hits, 'preview')
        })
      }
      const vector = quick ? undefined : encode(filters, id, signal)
      const first = await vocabulary
      if (signal.aborted) return
      const vocabularyOK = first && !first.error
      if (vocabularyOK && (first.exact || first.hits.length)) {
        deliver(first.hits, first.exact ? 'exact' : 'vocabulary')
        if (first.exact) {
          controller.abort()
          return
        }
      }
      if (quick) return

      // Only submit the neural search once the initial retrieval has completed.
      const embedding = await vector
      if (signal.aborted) return
      if (embedding && !embedding.lifetime.aborted) {
        const refined = await retrieve({ ...request, seq: request.seq + 1, vector: embedding.vector }, AbortSignal.any([signal, embedding.lifetime]))
        if (signal.aborted) return
        if (!embedding.lifetime.aborted && refined && !refined.error && (refined.hits.length || !vocabularyOK)) {
          deliver(refined.hits, refined.exact ? 'exact' : 'encoder')
          return
        }
      }

      if (vocabularyOK) {
        if (!first.hits.length) deliver([], 'vocabulary')
        return
      }
      const result = await fallback(filters, request.limit).catch(() => ({ hits: [], method: 'error' as const }))
      deliver(result.hits, result.method)
    })()
  }

  return { reset, run, useFiles, unload, cacheState, watchCache, download, removeCache }
}
