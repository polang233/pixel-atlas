import { spriteCanvas } from '../atlas'
import { earlyFetch } from './early'
import type { SearchHit } from './engine/search'
import { steadyFetch } from './engine/transfer'

const SPRITE_SIZE = 16
const MAX_CACHE_BYTES = 24 * 1024 * 1024
const MAX_CONCURRENT = 6
/** Downloads that a preloaded sheet may add when the others are busy. */
const URGENT_SLOTS = 2
const MAX_PENDING = 64

interface Job {
  url: string
  urgent: boolean
  stop: AbortController
  image: Promise<HTMLImageElement | null>
  resolve: (image: HTMLImageElement | null) => void
}

const cache = new Map<string, HTMLImageElement>()
const pending = new Map<string, Job>()
const queue: Job[] = []
/** The one preloaded sheet that no thumbnail has asked for yet. */
let speculative: Job | undefined
let cacheBytes = 0
let active = 0

function decodedBytes(image: HTMLImageElement) {
  return image.naturalWidth * image.naturalHeight * 4
}

function cacheSheet(url: string, image: HTMLImageElement) {
  const bytes = decodedBytes(image)
  // A replaced preload can still finish decoding next to its successor.
  if (bytes > MAX_CACHE_BYTES || cache.has(url)) return
  for (const [oldest, evicted] of cache) {
    if (cacheBytes + bytes <= MAX_CACHE_BYTES) break
    cache.delete(oldest)
    cacheBytes -= decodedBytes(evicted)
  }
  cache.set(url, image)
  cacheBytes += bytes
}

async function fetchSheet(url: string, signal: AbortSignal): Promise<HTMLImageElement | null> {
  try {
    const response = await steadyFetch((options) => earlyFetch(url, options), { mode: 'cors', credentials: 'omit', signal }, { answer: 15000, silence: 12000 })
    if (!response.ok) return null
    const source = URL.createObjectURL(await response.blob())
    try {
      const image = new Image()
      image.src = source
      await image.decode()
      const { naturalWidth: width, naturalHeight: height } = image
      return width && height && width % SPRITE_SIZE === 0 && height % SPRITE_SIZE === 0 ? image : null
    } finally {
      URL.revokeObjectURL(source)
    }
  } catch {
    return null
  }
}

function forget(job: Job) {
  if (pending.get(job.url) === job) pending.delete(job.url)
  if (speculative === job) speculative = undefined
}

function pump() {
  while (queue.length && active < MAX_CONCURRENT + (queue[0].urgent ? URGENT_SLOTS : 0)) {
    const job = queue.shift()!
    active++
    void fetchSheet(job.url, job.stop.signal).then((image) => {
      if (image) cacheSheet(job.url, image)
      forget(job)
      active--
      job.resolve(image)
      pump()
    })
  }
}

function loadSheet(url: string, urgent = false): Promise<HTMLImageElement | null> {
  const cached = cache.get(url)
  if (cached) {
    cache.delete(url)
    cache.set(url, cached)
    return Promise.resolve(cached)
  }
  const loading = pending.get(url)
  if (loading) {
    if (!urgent && speculative === loading) speculative = undefined
    return loading.image
  }
  if (!urgent && pending.size >= MAX_PENDING) return Promise.resolve(null)
  let resolve!: Job['resolve']
  const image = new Promise<HTMLImageElement | null>((done) => {
    resolve = done
  })
  const job: Job = { url, urgent, stop: new AbortController(), image, resolve }
  pending.set(url, job)
  if (urgent) {
    speculative = job
    queue.unshift(job)
  } else queue.push(job)
  pump()
  return image
}

/**
 * Fetch a sheet ahead of the queue, alongside the list of hits that will point into it.
 * Fast typing replaces the previous one, unless a thumbnail is already waiting for it.
 */
export function preloadSheet(url: string) {
  const previous = speculative
  if (previous && previous.url !== url) {
    forget(previous)
    previous.stop.abort()
    const waiting = queue.indexOf(previous)
    if (waiting >= 0) {
      queue.splice(waiting, 1)
      previous.resolve(null)
    }
  }
  void loadSheet(url, true)
}

export async function thumbnail(hit: SearchHit): Promise<HTMLCanvasElement | null> {
  const locator = hit.locator
  if (locator && Number.isInteger(locator.row) && locator.row >= 0) {
    try {
      const image = await loadSheet(locator.url)
      if (image) {
        const columns = image.naturalWidth / SPRITE_SIZE
        const x = (locator.row % columns) * SPRITE_SIZE
        const y = Math.floor(locator.row / columns) * SPRITE_SIZE
        if (y < image.naturalHeight) {
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = SPRITE_SIZE
          const context = canvas.getContext('2d')
          if (context) {
            context.drawImage(image, x, y, SPRITE_SIZE, SPRITE_SIZE, 0, 0, SPRITE_SIZE, SPRITE_SIZE)
            return canvas
          }
        }
      }
    } catch {
      // Use the original atlas tile when a preview cannot be drawn.
    }
  }
  return spriteCanvas(hit.cell)
}
