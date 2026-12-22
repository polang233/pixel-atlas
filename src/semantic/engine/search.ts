import { blend, DIMENSION, exactSubject, makeVocabulary, normalizeTerm, textQuery, unit, type Vocabulary, type WordMetadata, wordVector } from './query.ts'
import { type Candidate, diversify, dot, readShard } from './rank.ts'
import { steadyFetch } from './transfer.ts'

export interface SearchRequest {
  seq: number
  base: string
  query: string
  style: string
  subject?: string
  similar?: number
  vector?: Float32Array
  limit: number
  preview?: boolean
  parts?: string[]
  explore?: boolean
}

export interface SearchHit {
  cell: number
  subject: string
  score: number
  part?: number
  locator?: { url: string; row: number }
}

export interface SearchResponse {
  seq: number
  hits: SearchHit[]
  error?: string
  exact?: true
}

export type SearchAssetReader = (absoluteUrl: string, init: RequestInit) => Promise<Response>

export class SearchAssetError extends Error {
  readonly asset: string
  readonly status: number

  constructor(asset: string, status: number) {
    super(`Search asset ${asset} returned HTTP ${status}`)
    this.name = 'SearchAssetError'
    this.asset = asset
    this.status = status
  }
}

interface Manifest {
  version: number
  generation: string
  dimension: number
  count: number
  cellCount: number
  subjects: string[]
  sizes: number[]
  previews?: number
}

const MAX_SHARD_BYTES = 12 * 1024 * 1024
const CELL_BLOCK = 16384
const LOCK_BLOCK = 64
const OFFSET_BITS = 20
const PROBES = 16
const FETCH_BATCH = 6
const MAX_LIMIT = 200

interface Centroids {
  inverseNorms: Float32Array
  vectors: Int8Array
}

/** Wait for a shared download for as long as this request is wanted. The download itself goes on. */
function waitFor<T>(job: Promise<T>, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const stop = () => reject(signal.reason)
    job.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
    if (signal.aborted) stop()
    else signal.addEventListener('abort', stop)
  })
}

class Dataset {
  manifest?: Manifest
  centroids?: Centroids
  vocabulary?: Vocabulary
  wordMetadata?: WordMetadata
  aliases?: Map<string, string>

  private readonly base: string
  private readonly readAsset: SearchAssetReader
  private readonly shares: boolean
  private readonly jobs = new Map<string, Promise<unknown>>()
  private readonly shardCache = new Map<number, ArrayBuffer>()
  private shardBytes = 0

  /** `shares` keeps the files every search needs on their way while the visitor goes on typing. */
  constructor(base: string, readAsset: SearchAssetReader, shares: boolean) {
    this.base = base
    this.readAsset = readAsset
    this.shares = shares
  }

  private async fetch(path: string, signal: AbortSignal): Promise<Response> {
    const response = await steadyFetch((init) => this.readAsset(`${this.base}/${path}`, init), {
      signal,
      cache: path === 'manifest.json' ? 'no-cache' : 'default',
    })
    if (!response.ok) throw new SearchAssetError(path, response.status)
    return response
  }

  private share<T>(key: string, signal: AbortSignal, load: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (!this.shares) return load(signal)
    let job = this.jobs.get(key) as Promise<T> | undefined
    if (!job) {
      job = load(new AbortController().signal).finally(() => this.jobs.delete(key))
      this.jobs.set(key, job)
    }
    return waitFor(job, signal)
  }

  async loadManifest(signal: AbortSignal): Promise<Manifest> {
    return this.manifest ?? this.share('manifest', signal, (shared) => this.readManifest(shared))
  }

  async loadCentroids(manifest: Manifest, signal: AbortSignal): Promise<Centroids> {
    return this.centroids ?? this.share('centroids', signal, (shared) => this.readCentroids(manifest, shared))
  }

  async loadWordMetadata(signal: AbortSignal): Promise<WordMetadata> {
    return this.wordMetadata ?? this.share('words', signal, (shared) => this.readWordMetadata(shared))
  }

  async loadVocabulary(signal: AbortSignal): Promise<Vocabulary> {
    return this.vocabulary ?? this.share('vocabulary', signal, (shared) => this.readVocabulary(shared))
  }

  private async readManifest(signal: AbortSignal): Promise<Manifest> {
    const manifest: Manifest = await (await this.fetch('manifest.json', signal)).json()
    if (
      manifest.version !== 1 ||
      manifest.dimension !== DIMENSION ||
      !/^v1-[a-f0-9]{12}$/.test(manifest.generation) ||
      !Array.isArray(manifest.subjects) ||
      !Array.isArray(manifest.sizes) ||
      manifest.sizes.length !== 4096
    ) {
      throw new Error('Unsupported search index manifest')
    }
    signal.throwIfAborted()
    this.manifest = manifest
    return manifest
  }

  private asset(path: string, signal: AbortSignal): Promise<Response> {
    return this.fetch(`${this.manifest?.generation}/${path}`, signal)
  }

  private async readCentroids(manifest: Manifest, signal: AbortSignal): Promise<Centroids> {
    const buffer = await (await this.asset('centroids.bin', signal)).arrayBuffer()
    const count = manifest.sizes.length
    if (buffer.byteLength !== (4 + DIMENSION) * count) throw new Error('Invalid centroid file')
    signal.throwIfAborted()
    this.centroids = {
      inverseNorms: new Float32Array(buffer, 0, count),
      vectors: new Int8Array(buffer, 4 * count),
    }
    return this.centroids
  }

  private async readWordMetadata(signal: AbortSignal): Promise<WordMetadata> {
    const metadata: WordMetadata = await (await this.asset('words.json', signal)).json()
    const aliases = new Map(Object.entries(metadata.aliases))
    signal.throwIfAborted()
    this.aliases = aliases
    this.wordMetadata = metadata
    return metadata
  }

  private async readVocabulary(signal: AbortSignal): Promise<Vocabulary> {
    // The larger binary is fetched only for searches that actually need text.
    const [metadata, buffer] = await Promise.all([this.loadWordMetadata(signal), this.asset('words.bin', signal).then((r) => r.arrayBuffer())])
    signal.throwIfAborted()
    this.vocabulary = makeVocabulary(metadata, buffer)
    return this.vocabulary
  }

  async loadShard(id: number, count: number, signal: AbortSignal): Promise<ArrayBuffer> {
    const cached = this.shardCache.get(id)
    if (cached) {
      this.shardCache.delete(id)
      this.shardCache.set(id, cached)
      return cached
    }
    const buffer = await (await this.asset(`shards/${id}.bin`, signal)).arrayBuffer()
    if (buffer.byteLength !== (12 + DIMENSION) * count) throw new Error(`Invalid image shard ${id}`)
    signal.throwIfAborted()
    while (this.shardBytes + buffer.byteLength > MAX_SHARD_BYTES) {
      const oldest = this.shardCache.entries().next().value
      if (!oldest) break
      this.shardCache.delete(oldest[0])
      this.shardBytes -= oldest[1].byteLength
    }
    if (buffer.byteLength <= MAX_SHARD_BYTES) {
      this.shardCache.set(id, buffer)
      this.shardBytes += buffer.byteLength
    }
    return buffer
  }

  async loadExample(cell: number, manifest: Manifest, signal: AbortSignal): Promise<Float32Array | undefined> {
    if (!Number.isInteger(cell) || cell < 0 || cell >= manifest.cellCount) {
      throw new Error('Similar cell is outside the color map')
    }
    const block = Math.floor(cell / CELL_BLOCK)
    const locations = new Uint32Array(await (await this.asset(`cells/${block}.bin`, signal)).arrayBuffer())
    const value = locations[cell % CELL_BLOCK]
    if (value === undefined) throw new Error('Invalid cell locator')
    if (value === 0xffffffff) return undefined
    const id = value >>> OFFSET_BITS
    const row = value & ((1 << OFFSET_BITS) - 1)
    const count = manifest.sizes[id]
    if (row >= count) throw new Error('Invalid cell location')
    const shard = readShard(await this.loadShard(id, count, signal), count)
    if (shard.cells[row] !== cell) throw new Error('Cell location does not match its shard')
    const start = row * DIMENSION
    return unit(Float32Array.from(shard.vectors.subarray(start, start + DIMENSION)))
  }

  async loadLock(subject: number, signal: AbortSignal): Promise<[number, number][]> {
    const block = Math.floor(subject / LOCK_BLOCK)
    const locks: [number, number][][] = await (await this.asset(`locks/${block}.json`, signal)).json()
    const entries = locks[subject % LOCK_BLOCK]
    if (!Array.isArray(entries) || !entries.length) throw new Error('Invalid subject postings')
    return entries
  }
}

function orderShards(centers: Centroids, vector: Float32Array, ids: number[]): number[] {
  return ids
    .map((id) => ({ id, score: dot(vector, centers.vectors, id * DIMENSION) * centers.inverseNorms[id] }))
    .sort((a, b) => b.score - a.score || a.id - b.id)
    .map(({ id }) => id)
}

function subjectBoosts(subjects: string[], terms: string[]): Float32Array {
  return Float32Array.from(subjects, (subject) => {
    const normalized = normalizeTerm(subject)
    if (terms.includes(normalized)) return 0.056
    const head = terms.at(-1)
    return head && ` ${normalized} `.includes(` ${head} `) ? 0.026 : 0
  })
}

export class SearchEngine {
  private dataset?: Dataset
  private base?: string
  private readonly reader?: SearchAssetReader
  private readonly shares: boolean

  /**
   * A custom reader, such as the CLI's, may read file: bases and can cancel every download.
   * A page that brings its own reader sets `shares`: downloads outlive a query, and only HTTP is allowed.
   */
  constructor(reader?: SearchAssetReader, { shares = !reader }: { shares?: boolean } = {}) {
    this.reader = reader
    this.shares = shares
  }

  async search(request: SearchRequest, signal: AbortSignal): Promise<SearchHit[]> {
    return (await this.searchWithDetails(request, signal)).hits
  }

  async searchWithDetails(request: SearchRequest, signal: AbortSignal): Promise<Pick<SearchResponse, 'hits' | 'exact'>> {
    const base = new URL(request.base)
    const allowed = ['http:', 'https:'].includes(base.protocol) || (this.reader && !this.shares && base.protocol === 'file:')
    if (!allowed || base.search || base.hash || request.base.endsWith('/')) {
      throw new Error('Search base must be an absolute asset URL without a trailing slash')
    }
    if (!Number.isFinite(request.limit)) throw new Error('Invalid search limit')
    const limit = Math.max(0, Math.min(MAX_LIMIT, Math.floor(request.limit)))
    if (!limit) return { hits: [] }

    if (!this.dataset || this.base !== request.base) {
      this.base = request.base
      this.dataset = new Dataset(request.base, this.reader ?? ((url, init) => fetch(url, init)), this.shares)
    }
    const dataset = this.dataset
    const manifest = await dataset.loadManifest(signal)
    const subjectText = request.subject ?? ''
    const subjectName = normalizeTerm(subjectText)
    const styleName = normalizeTerm(request.style)
    const query = request.query.trim().slice(0, 256)
    const imageMode = request.similar !== undefined
    const precise = request.explore === false && !imageMode && !!(query || subjectName)
    let subject = exactSubject(manifest.subjects, subjectText, precise ? dataset.aliases : undefined)
    const whole = request.query.trim() || subjectText
    let match = precise ? exactSubject(manifest.subjects, whole, dataset.aliases) : -1
    if (precise && request.vector === undefined && !dataset.aliases && (match < 0 || (subjectName && subject < 0))) {
      await dataset.loadWordMetadata(signal)
      subject = exactSubject(manifest.subjects, subjectText, dataset.aliases)
      match = exactSubject(manifest.subjects, whole, dataset.aliases)
    }
    if (subjectName && subject < 0) return { hits: [] }

    let exact = false
    // Match the entire input before tokenization can discard unknown words.
    if (match >= 0 && (subject < 0 || subject === match)) {
      subject = match
      exact = true
    }

    const useWords = styleName || (!exact && !imageMode && request.vector === undefined && (query || subjectName))
    const vocabulary = useWords ? await dataset.loadVocabulary(signal) : undefined
    const styleRow = vocabulary?.styles.get(styleName)
    const style = vocabulary && styleRow !== undefined ? wordVector(vocabulary, styleRow) : undefined
    if (styleName && !style) throw new Error(`Unknown search style: ${request.style}`)

    let primary: Float32Array | undefined
    let terms: string[] = []
    // Exact searches rank within the postings by style when one is provided.
    if (imageMode) {
      primary = await dataset.loadExample(request.similar as number, manifest, signal)
      if (!primary) return { hits: [] }
    } else if (!exact && request.vector !== undefined) {
      if (!(request.vector instanceof Float32Array) || request.vector.length !== DIMENSION) {
        throw new Error('Search vector must be a 256-dimensional Float32Array')
      }
      primary = unit(request.vector)
    } else if (!exact && vocabulary) {
      const text = textQuery(query, vocabulary)
      primary = text?.vector
      terms = text?.terms ?? []
      if (!primary && subject >= 0) primary = textQuery(manifest.subjects[subject], vocabulary)?.vector
    }

    const scoring = primary && style ? blend(primary, style, imageMode ? 0.22 : 0.32) : (primary ?? style)
    if (!scoring && !exact) return { hits: [] }
    const centers = scoring ? await dataset.loadCentroids(manifest, signal) : undefined
    const lock = subject >= 0 ? await dataset.loadLock(subject, signal) : undefined
    const ids = lock?.map(([id]) => id) ?? manifest.sizes.flatMap((size, id) => (size ? [id] : []))
    const ordered = centers && scoring ? orderShards(centers, scoring, ids) : ids
    const probes = lock ? ordered : ordered.slice(0, PROBES)
    if (centers && primary && style && !lock) {
      for (const id of orderShards(centers, primary, ids).slice(0, 6)) {
        if (!probes.includes(id)) probes.push(id)
      }
    }

    const boosts = terms.length && !lock ? subjectBoosts(manifest.subjects, terms) : undefined
    const shortlistSize = Math.max(160, 5 * limit)
    let candidates: Candidate[] = []
    const scanned = new Set<number>()
    const scan = async (shards: number[]) => {
      for (let i = 0; i < shards.length; i += FETCH_BATCH) {
        const batch = shards.slice(i, i + FETCH_BATCH)
        const buffers = await Promise.all(batch.map((id) => dataset.loadShard(id, manifest.sizes[id], signal)))
        signal.throwIfAborted()
        for (const [index, id] of batch.entries()) {
          if (scanned.has(id)) continue
          scanned.add(id)
          const shard = readShard(buffers[index], manifest.sizes[id])
          for (let row = 0; row < shard.cells.length; row++) {
            const cell = shard.cells[row]
            const label = shard.subjects[row]
            if (cell === request.similar || (subject >= 0 && label !== subject)) continue
            const relevance = scoring ? dot(scoring, shard.vectors, row * DIMENSION) * shard.inverseNorms[row] : 0
            const score = relevance + (boosts?.[label] ?? 0)
            candidates.push({ cell, subject: label, score, row, shard, shardId: id })
          }
        }
        candidates.sort((a, b) => b.score - a.score || a.cell - b.cell)
        candidates = candidates.slice(0, shortlistSize)
      }
    }

    if (lock) {
      // Sparse locks seed from both the best centroids and the densest postings.
      const densest = [...lock]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([id]) => id)
      await scan([...new Set([...probes.slice(0, PROBES), ...densest])])
      const remaining = probes.filter((id) => !scanned.has(id))
      const target = Math.min(
        limit,
        lock.reduce((sum, [, count]) => sum + count, 0),
      )
      for (let i = 0; candidates.length < target && i < remaining.length; i += FETCH_BATCH) {
        await scan(remaining.slice(i, i + FETCH_BATCH))
      }
    } else {
      await scan(probes)
    }

    const mode = imageMode ? 'similar' : precise ? 'precise' : lock ? 'locked' : 'text'
    const previewBase = request.preview === true && manifest.previews === 1 ? `${request.base}/${manifest.generation}/previews` : undefined
    const hits = diversify(candidates, limit, mode).map(({ cell, subject, score, row, shardId }) => {
      const hit: SearchHit = { cell, subject: manifest.subjects[subject], score }
      if (previewBase) hit.locator = { url: `${previewBase}/${shardId}.webp`, row }
      return hit
    })
    return { hits, exact: exact ? true : undefined }
  }
}
