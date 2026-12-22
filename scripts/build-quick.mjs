// Precompute the first results of every plain precise subject search for the local search generation.
//
// Subjects are packed by eight in manifest order: group = floor(id / 8), slot = id % 8.
//   <group>.json       cell numbers per slot, in result order, 0 to 96 each
//   <group>.webp       results 0 to 11, row = slot * 12 + rank
//   <group>-more.webp  results 12 to 95, row = slot * 84 + rank - 12
// Both sheets are 12 sprites wide. A slot stays empty when its name cannot select that subject,
// so the page must use the regular search for it.
import { access, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { exactSubject } from '../src/semantic/engine/query.ts'
import { SearchEngine } from '../src/semantic/engine/search.ts'

const loaded = createRequire(new URL('../cli/package.json', import.meta.url))('sharp')
const sharp = loaded.default ?? loaded

const GROUP = 8
const COLUMNS = 12
const FIRST = 12
// The page asks for 96 results. The engine stops reading postings based on this limit, so keep them equal.
const LIMIT = 96
const MORE = LIMIT - FIRST
const SPRITE = 16
const CHANNELS = 4
const STRIDE = COLUMNS * SPRITE * CHANNELS
// Decode each preview sheet once per window. A window holds about 100 MB of output pixels.
const WINDOW = 128
const CONCURRENCY = 8
const MAX_CACHE_BYTES = 256 * 1024 * 1024

const source = resolve('public/atlas/semantic/search')
const base = pathToFileURL(source).href
const { generation, subjects, previews } = JSON.parse(await readFile(resolve(source, 'manifest.json'), 'utf8'))
if (!/^v1-[a-f0-9]{12}$/.test(generation)) throw new Error('Unexpected search generation')
if (previews !== 1) throw new Error('Build the search previews first')

const target = resolve('public/quick', generation)
const exists = await access(target).then(
  () => true,
  (error) => {
    if (error.code !== 'ENOENT') throw error
    return false
  },
)
if (exists) throw new Error(`${target} already exists. Remove it to build this generation again.`)

const cache = new Map()
let cacheBytes = 0

/** Keep recently used index files in memory. Neighboring subjects often share shards. */
async function readAsset(url) {
  if (!url.startsWith(`${base}/`)) throw new Error('Search asset outside the semantic index base')
  let bytes = cache.get(url)
  if (bytes) cache.delete(url)
  else {
    bytes = await readFile(fileURLToPath(url))
    cacheBytes += bytes.byteLength
  }
  cache.set(url, bytes)
  for (const [oldest, evicted] of cache) {
    if (cacheBytes <= MAX_CACHE_BYTES) break
    cache.delete(oldest)
    cacheBytes -= evicted.byteLength
  }
  return new Response(bytes)
}

async function each(items, task) {
  const queue = items[Symbol.iterator]()
  const work = async () => {
    for (const item of queue) await task(item)
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, work))
}

const engine = new SearchEngine(readAsset)

async function searchSubject(id) {
  const query = subjects[id]
  if (exactSubject(subjects, query) !== id) return []
  // A fresh signal per search keeps finished downloads collectable.
  const request = { seq: 0, base, query, style: '', explore: false, limit: LIMIT, preview: true }
  const { hits, exact } = await engine.searchWithDetails(request, new AbortController().signal)
  if (!exact || !hits.length || hits.length > LIMIT || hits.some((hit) => hit.subject !== query || !hit.locator)) {
    throw new Error(`Unexpected precise results for subject ${id} (${query})`)
  }
  return hits
}

function copySprite(sheet, row, output, outputRow) {
  const { data, info } = sheet
  const columns = info.width / SPRITE
  const x = (row % columns) * SPRITE
  const y = Math.floor(row / columns) * SPRITE
  if (y + SPRITE > info.height) throw new Error(`Preview row ${row} is outside its sheet`)
  const left = (outputRow % COLUMNS) * SPRITE
  const top = Math.floor(outputRow / COLUMNS) * SPRITE
  for (let line = 0; line < SPRITE; line++) {
    const start = ((y + line) * info.width + x) * CHANNELS
    data.copy(output, (top + line) * STRIDE + left * CHANNELS, start, start + SPRITE * CHANNELS)
  }
}

async function readSheet(url) {
  const sheet = await sharp(fileURLToPath(url)).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width, height, channels } = sheet.info
  if (channels !== CHANNELS || width % SPRITE || height % SPRITE) throw new Error(`Invalid preview sheet ${url}`)
  return sheet
}

const blank = (results) => Buffer.alloc((GROUP * results * SPRITE * STRIDE) / COLUMNS)
const encode = (pixels) =>
  sharp(pixels, { raw: { width: COLUMNS * SPRITE, height: pixels.length / STRIDE, channels: CHANNELS } })
    .webp({ lossless: true, effort: 6 })
    .toBuffer()

const groups = Math.ceil(subjects.length / GROUP)
await mkdir(resolve('.local'), { recursive: true })
// Stage outside public/ so that an interrupted run is never published.
const temporary = await mkdtemp(resolve('.local/quick-'))
try {
  const staged = resolve(temporary, generation)
  await mkdir(staged)
  let results = 0
  let skipped = 0
  for (let start = 0; start < groups; start += WINDOW) {
    const end = Math.min(groups, start + WINDOW)
    const window = []
    const sprites = new Map()
    for (let group = start; group < end; group++) {
      const cells = []
      const first = blank(FIRST)
      const more = blank(MORE)
      for (let id = group * GROUP; id < Math.min(subjects.length, (group + 1) * GROUP); id++) {
        const slot = id % GROUP
        const hits = await searchSubject(id)
        if (!hits.length) skipped++
        results += hits.length
        cells.push(hits.map((hit) => hit.cell))
        for (const [rank, { locator }] of hits.entries()) {
          const copy =
            rank < FIRST
              ? { row: locator.row, output: first, outputRow: slot * FIRST + rank }
              : { row: locator.row, output: more, outputRow: slot * MORE + rank - FIRST }
          const copies = sprites.get(locator.url)
          if (copies) copies.push(copy)
          else sprites.set(locator.url, [copy])
        }
      }
      window.push({ group, cells, first, more })
    }

    await each(sprites, async ([url, copies]) => {
      const sheet = await readSheet(url)
      for (const { row, output, outputRow } of copies) copySprite(sheet, row, output, outputRow)
    })
    await each(window, async ({ group, cells, first, more }) => {
      await writeFile(resolve(staged, `${group}.json`), JSON.stringify(cells))
      await writeFile(resolve(staged, `${group}.webp`), await encode(first))
      await writeFile(resolve(staged, `${group}-more.webp`), await encode(more))
    })
    console.log(`${end}/${groups} groups`)
  }

  await mkdir(dirname(target), { recursive: true })
  // Renaming fails if another run has already published this generation.
  await rename(staged, target)
  console.log(`Quick results ready at ${target} (${subjects.length} subjects, ${results} results, ${skipped} left to regular search)`)
} finally {
  await rm(temporary, { recursive: true, force: true })
}
