import { spriteCanvas } from '../atlas'
import type { SearchHit } from './engine/search'
import { steadyFetch } from './engine/transfer'

const SPRITE_SIZE = 16
const MAX_CACHE_BYTES = 24 * 1024 * 1024
const MAX_CONCURRENT = 6
const MAX_PENDING = 64

const cache = new Map<string, HTMLImageElement>()
const pending = new Map<string, Promise<HTMLImageElement | null>>()
const queue: { url: string; resolve: (image: HTMLImageElement | null) => void }[] = []
let cacheBytes = 0
let active = 0

function decodedBytes(image: HTMLImageElement) {
  return image.naturalWidth * image.naturalHeight * 4
}

function cacheSheet(url: string, image: HTMLImageElement) {
  const bytes = decodedBytes(image)
  if (bytes > MAX_CACHE_BYTES) return
  for (const [oldest, evicted] of cache) {
    if (cacheBytes + bytes <= MAX_CACHE_BYTES) break
    cache.delete(oldest)
    cacheBytes -= decodedBytes(evicted)
  }
  cache.set(url, image)
  cacheBytes += bytes
}

async function fetchSheet(url: string): Promise<HTMLImageElement | null> {
  try {
    const response = await steadyFetch((options) => fetch(url, options), { mode: 'cors', credentials: 'omit' }, { answer: 15000, silence: 12000 })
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

function pump() {
  while (active < MAX_CONCURRENT && queue.length) {
    const { url, resolve } = queue.shift()!
    active++
    void fetchSheet(url).then((image) => {
      if (image) cacheSheet(url, image)
      pending.delete(url)
      active--
      resolve(image)
      pump()
    })
  }
}

function loadSheet(url: string): Promise<HTMLImageElement | null> {
  const cached = cache.get(url)
  if (cached) {
    cache.delete(url)
    cache.set(url, cached)
    return Promise.resolve(cached)
  }
  const loading = pending.get(url)
  if (loading) return loading
  if (pending.size >= MAX_PENDING) return Promise.resolve(null)
  const job = new Promise<HTMLImageElement | null>((resolve) => queue.push({ url, resolve }))
  pending.set(url, job)
  pump()
  return job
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
