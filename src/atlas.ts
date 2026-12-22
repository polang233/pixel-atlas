/**
 * Access to the streaming atlas built by pipeline/build_atlas.py.
 * A "cell" (y * side + x) is the id of a sprite on the colour-wheel disc.
 */
import { type ColorWord, translateQuery } from './search-zh.ts'
import { correctEnglish } from './semantic/engine/spelling.ts'
import { steadyFetch } from './semantic/engine/transfer.ts'

export interface LevelMeta {
  cells: number
  px: number
  tiles: number
}
export interface AtlasMeta {
  side: number
  count: number
  l1: LevelMeta
  l2: LevelMeta
}

/**
 * Base URL of the atlas, without a trailing slash. Defaults to the copy under
 * public/atlas; set VITE_ATLAS_BASE (see .env.example) to stream it from another
 * origin, such as an R2 bucket behind a custom domain.
 */
const envBase: string | undefined = import.meta.env?.VITE_ATLAS_BASE
export const ATLAS = (envBase?.trim() || '/atlas').replace(/\/+$/, '')

// Set only by the lite Space build, which keeps the large semantic assets on another origin.
const remoteBase: string | undefined = import.meta.env?.VITE_SPACE_REMOTE_BASE
const remoteAssets = /^semantic\/(?:map\/(?:districts|tiles)|styles|search)(?:\/|$)/

/** URL of an atlas path, on whichever origin holds it. */
export const atlasUrl = (path: string) => `${remoteBase && remoteAssets.test(path) ? remoteBase : ATLAS}/${path}`

/**
 * Every atlas request is made in CORS mode and without credentials, so the
 * response stays readable when the atlas is on another origin and the bitmaps
 * decoded from it can be drawn to a canvas or uploaded to WebGL without tainting.
 */
const CORS: RequestInit = { mode: 'cors', credentials: 'omit' }

/** Fetch a file of the atlas by its path under the base, e.g. `overview.png`. */
export const atlasFetch = (path: string, init?: RequestInit): Promise<Response> =>
  steadyFetch((options) => fetch(atlasUrl(path), options), { ...CORS, ...init })

let metaP: Promise<AtlasMeta> | null = null
export const loadMeta = (): Promise<AtlasMeta> => {
  metaP ??= atlasFetch('meta.json')
    .then((r) => {
      if (!r.ok) throw new Error('Atlas metadata unavailable')
      return r.json()
    })
    .catch((error) => {
      metaP = null
      throw error
    })
  return metaP
}

// ---- tile bitmaps (shared by the hero renderer and sprite crops) -------------

const bitmapCache = new Map<string, Promise<ImageBitmap | null>>()
let downloaded = 0
export const bytesDownloaded = () => downloaded

export function tileUrl(level: 1 | 2, tx: number, ty: number) {
  return `${ATLAS}/l${level}/${tx}_${ty}.webp`
}

/** Fetch + decode a tile. Level-2 bitmaps stay cached (LRU) for crops. */
export function tileBitmap(level: 1 | 2, tx: number, ty: number, keep = level === 2): Promise<ImageBitmap | null> {
  const url = tileUrl(level, tx, ty)
  const hit = bitmapCache.get(url)
  if (hit) {
    bitmapCache.delete(url)
    bitmapCache.set(url, hit)
    return hit
  }
  const p = steadyFetch((options) => fetch(url, options), CORS)
    .then((r) => (r.ok ? r.blob() : null))
    .then((b) => {
      if (!b) return null
      downloaded += b.size
      return createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
    })
    .catch(() => null)
  if (keep) {
    bitmapCache.set(url, p)
    p.then((image) => {
      if (!image && bitmapCache.get(url) === p) bitmapCache.delete(url)
    })
    while (bitmapCache.size > 48) {
      const [k, v] = bitmapCache.entries().next().value!
      bitmapCache.delete(k)
      v.then((bm) => bm?.close())
    }
  }
  return p
}

/** The 16x16 sprite at a cell, as a canvas. */
export async function spriteCanvas(cell: number): Promise<HTMLCanvasElement | null> {
  const m = await loadMeta()
  const x = cell % m.side
  const y = Math.floor(cell / m.side)
  const n = m.l2.cells
  const bm = await tileBitmap(2, Math.floor(x / n), Math.floor(y / n))
  if (!bm) return null
  const c = document.createElement('canvas')
  c.width = c.height = 16
  c.getContext('2d')!.drawImage(bm, (x % n) * 16, (y % n) * 16, 16, 16, 0, 0, 16, 16)
  return c
}

// ---- captions -----------------------------------------------------------------

export interface CellInfo {
  cell: number
  id: number
  subject: string
  caption: string
  captionZh?: string
  captionZhStatus?: 'candidate' | 'reviewed'
}
type CapRow = [number, number, string] | null
const capChunks = new Map<string, Promise<CapRow[]>>()

// Keep local captions independent of the atlas CDN and the static Space.
const zhBase = import.meta.env?.VITE_CAP_ZH_BASE?.trim().replace(/\/+$/, '')
export const hasChineseCaptions = !!zhBase && import.meta.env?.VITE_SPACE !== '1'
export function useChineseCaptions() {
  return hasChineseCaptions && typeof document !== 'undefined' && document.documentElement.lang === 'zh-CN'
}

export function displayCaption(info: CellInfo) {
  return useChineseCaptions() && info.captionZh ? info.captionZh : info.caption
}

let retryAfter = 0
async function readOptional(path: string) {
  try {
    const response = await fetch(`${zhBase}/${path}.json`, { ...CORS, headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(600) })
    if (response.ok) return await response.json()
  } catch (error) {
    // Avoid paying another timeout per tile in a large sheet export.
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) retryAfter = Date.now() + 5000
  }
  return null
}

let zhIndex: Promise<boolean> | undefined
const zhChunks = new Map<string, Promise<unknown[] | null>>()

async function addChinese(info: CellInfo, key: string, slot: number, meta: AtlasMeta) {
  if (Date.now() < retryAfter) return
  zhIndex ??= readOptional('manifest').then((index) => {
    if (index?.version === 1 && index.count === meta.count && index.cells === meta.l2.cells) return true
    retryAfter = Date.now() + 30000
    zhIndex = undefined
    return false
  })
  if (!(await zhIndex)) return
  let chunk = zhChunks.get(key)
  if (!chunk) {
    chunk = readOptional(key).then((rows) => {
      if (Array.isArray(rows) && rows.length === meta.l2.cells ** 2) return rows
      if (zhChunks.get(key) === chunk) zhChunks.delete(key)
      return null
    })
    zhChunks.set(key, chunk)
    if (zhChunks.size > 32) zhChunks.delete(zhChunks.keys().next().value!)
  }
  const row = (await chunk)?.[slot]
  if (!Array.isArray(row) || row.length !== 4) return
  const [id, en, zh, status] = row
  if (id !== info.id || en !== info.caption || typeof zh !== 'string' || !zh.trim() || (status !== 'candidate' && status !== 'reviewed')) return
  info.captionZh = zh.trim()
  info.captionZhStatus = status
}

export async function cellInfo(cell: number, includeZh = useChineseCaptions()): Promise<CellInfo | null> {
  const m = await loadMeta()
  const x = cell % m.side
  const y = Math.floor(cell / m.side)
  const n = m.l2.cells
  const key = `${Math.floor(x / n)}_${Math.floor(y / n)}`
  let p = capChunks.get(key)
  if (!p) {
    p = atlasFetch(`cap/${key}.json`)
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => [])
    p.then((rows) => {
      if (!rows.length && capChunks.get(key) === p) capChunks.delete(key)
    })
    capChunks.set(key, p)
    if (capChunks.size > 64) capChunks.delete(capChunks.keys().next().value!)
  }
  const [rows, subjects] = await Promise.all([p, loadSubjects()])
  const slot = (y % n) * n + (x % n)
  const row = rows[slot]
  if (!row) return null
  const info: CellInfo = { cell, id: row[0], subject: subjects[row[1]][0], caption: row[2] }
  if (includeZh && hasChineseCaptions) await addChinese(info, key, slot, m)
  return info
}

// ---- search ---------------------------------------------------------------------

let subjectsP: Promise<[string, number][]> | null = null
const loadSubjects = (): Promise<[string, number][]> => {
  subjectsP ??= atlasFetch('subjects.json')
    .then((r) => {
      if (!r.ok) throw new Error('Subject list unavailable')
      return r.json()
    })
    .catch((error) => {
      subjectsP = null
      throw error
    })
  return subjectsP
}

interface Index {
  subjects: [string, number][]
  offsets: Uint32Array
  cells: Uint32Array
  words: string[][]
}
let indexP: Promise<Index> | null = null
export function loadIndex(): Promise<Index> {
  indexP ??= Promise.all([
    loadSubjects(),
    atlasFetch('cells.bin').then((r) => {
      if (!r.ok) throw new Error('Cell index unavailable')
      return r.arrayBuffer()
    }),
  ])
    .then(([subjects, buf]) => {
      downloaded += buf.byteLength
      const offsets = new Uint32Array(subjects.length + 1)
      subjects.forEach(([, n], i) => {
        offsets[i + 1] = offsets[i] + n
      })
      if (buf.byteLength !== offsets[subjects.length] * 4) throw new Error('Invalid subject index length')
      return { subjects, offsets, cells: new Uint32Array(buf), words: subjects.map(([s]) => s.split(/[\s-]+/)) }
    })
    .catch((error) => {
      indexP = null
      throw error
    })
  return indexP
}

export type SearchResult =
  | { kind: 'color'; rgb: [number, number, number]; label: string; color?: ColorWord }
  | {
      kind: 'subject'
      /** matched subjects, best first */
      subjects: { name: string; count: number; index: number }[]
      cells: Uint32Array
      total: number
      color: ColorWord | null
      english: string
    }
  | { kind: 'none'; english: string }

const HEX = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i

/** rgba pixels of overview.png — used for colour filters and colour search */
export interface Overview {
  side: number
  px: Uint8ClampedArray
}

function hsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255
  g /= 255
  b /= 255
  const mx = Math.max(r, g, b)
  const mn = Math.min(r, g, b)
  const l = (mx + mn) / 2
  const d = mx - mn
  if (d < 1e-6) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= 60
  if (h < 0) h += 360
  return [h, s, l]
}

export function colorMatches(c: ColorWord, r: number, g: number, b: number) {
  const [h, s, l] = hsl(r, g, b)
  if (c.grey) return s < 0.14 && l >= c.l[0] && l <= c.l[1]
  if (s < 0.18) return false
  const inHue = c.h[0] <= c.h[1] ? h >= c.h[0] && h <= c.h[1] : h >= c.h[0] || h <= c.h[1]
  return inHue && l >= c.l[0] && l <= c.l[1]
}

/** Whether a search reads the colours of overview.png. Plain subjects need not wait for that download. */
export function readsColour(raw: string) {
  const q = raw.trim().toLowerCase()
  if (HEX.test(q) || translateQuery(q).color) return true
  // The search may fall back to the corrected spelling, e.g. "purpel" as a colour.
  const corrected = correctEnglish(raw)
  return !!corrected && !!translateQuery(corrected).color
}

export async function search(raw: string, ov: Overview): Promise<SearchResult | null> {
  const q = raw.trim().toLowerCase()
  if (!q) return null
  const result = await searchText(q, ov)
  if (result.kind !== 'none') return result
  // Only a query without any match is respelled, so existing results keep their order.
  const corrected = correctEnglish(raw)
  if (!corrected) return result
  const retry = await searchText(corrected.toLowerCase(), ov)
  return retry.kind === 'none' ? result : retry
}

async function searchText(q: string, ov: Overview): Promise<SearchResult> {
  const hex = q.match(HEX)
  if (hex) {
    let h = hex[1]
    if (h.length === 3) h = [...h].map((c) => c + c).join('')
    const n = parseInt(h, 16)
    return { kind: 'color', rgb: [n >> 16, (n >> 8) & 255, n & 255], label: `#${h}` }
  }
  const { english, color } = translateQuery(q)
  const words = english.split(/\s+/).filter(Boolean)
  if (!words.length) {
    if (color) return { kind: 'color', rgb: color.rgb, label: color.label, color }
    return { kind: 'none', english }
  }
  const idx = await loadIndex()
  const phrase = words.join(' ')
  const scored: { i: number; score: number }[] = []
  const plural = (w: string) => [w, `${w}s`, `${w}es`, w.replace(/s$/, '')]
  for (let pass = 0; pass < 2 && !scored.length; pass++) {
    idx.words.forEach((sw, i) => {
      const ok = words.every((w) => sw.some((x) => (pass === 0 ? plural(w).includes(x) : x.startsWith(w) || (w.length > 3 && x.includes(w)))))
      if (!ok) return
      const name = idx.subjects[i][0]
      let score = name === phrase ? 1000 : sw[sw.length - 1] === words[words.length - 1] ? 200 : 50
      score -= sw.length * 6
      scored.push({ i, score })
    })
  }
  if (!scored.length) return { kind: 'none', english }
  scored.sort((a, b) => b.score - a.score || idx.subjects[b.i][1] - idx.subjects[a.i][1])

  const top = scored.slice(0, 60)
  let total = 0
  for (const { i } of top) total += idx.subjects[i][1]
  const out = new Uint32Array(Math.min(total, 80_000))
  let k = 0
  for (const { i } of top) {
    for (let j = idx.offsets[i]; j < idx.offsets[i + 1] && k < out.length; j++) {
      const cell = idx.cells[j]
      if (color) {
        const p = cell * 4
        if (!colorMatches(color, ov.px[p], ov.px[p + 1], ov.px[p + 2])) continue
      }
      out[k++] = cell
    }
  }
  const cells = out.slice(0, k)
  return {
    kind: 'subject',
    subjects: top.map(({ i }) => ({ name: idx.subjects[i][0], count: idx.subjects[i][1], index: i })),
    cells,
    total: color ? cells.length : total,
    color,
    english,
  }
}

/** cell whose average colour is closest to rgb */
export function nearestColorCell(ov: Overview, rgb: [number, number, number]) {
  let best = -1
  let bd = Infinity
  const [r, g, b] = rgb
  for (let i = 0, n = ov.side * ov.side; i < n; i++) {
    const p = i * 4
    if (ov.px[p + 3] === 0) continue
    const dr = ov.px[p] - r
    const dg = ov.px[p + 1] - g
    const db = ov.px[p + 2] - b
    const d = 2 * dr * dr + 4 * dg * dg + 3 * db * db
    if (d < bd) {
      bd = d
      best = i
    }
  }
  return best
}
