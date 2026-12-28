import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import sharp from 'sharp'

const SPRITE_SIZE = 16
const CHANNELS = 4
const TILE_CONCURRENCY = 4

export function createAtlas(assets) {
  let metaPromise
  let subjectsPromise
  return {
    assets,
    meta() {
      metaPromise ??= assets.json('meta.json').then((meta) => {
        if (
          !Number.isSafeInteger(meta?.side) ||
          meta.side < 1 ||
          !Number.isSafeInteger(meta.side ** 2) ||
          !Number.isSafeInteger(meta.l2?.cells) ||
          meta.l2.cells < 1 ||
          meta.l2.cells > 256 ||
          meta.l2.px !== SPRITE_SIZE
        ) {
          throw new Error('Invalid atlas metadata')
        }
        return meta
      })
      return metaPromise
    },
    subjects() {
      subjectsPromise ??= assets.json('subjects.json').then((subjects) => {
        if (!Array.isArray(subjects)) throw new Error('Invalid atlas subjects')
        const offsets = [0]
        for (const row of subjects) {
          if (!Array.isArray(row) || typeof row[0] !== 'string' || !Number.isSafeInteger(row[1]) || row[1] < 0) {
            throw new Error('Invalid atlas subject')
          }
          offsets.push(offsets.at(-1) + row[1])
        }
        return { subjects, offsets, count: offsets.at(-1) }
      })
      return subjectsPromise
    },
  }
}

function locate(meta, cell) {
  if (!Number.isSafeInteger(cell) || cell < 0 || cell >= meta.side ** 2) throw new Error('Cell outside atlas')
  const x = cell % meta.side
  const y = Math.floor(cell / meta.side)
  const size = meta.l2.cells
  return { key: `${Math.floor(x / size)}_${Math.floor(y / size)}`, x: x % size, y: y % size }
}

function spriteInfo(subjects, captions, { cell, x, y }, tileCells) {
  const row = captions[y * tileCells + x]
  if (!row) throw new Error(`No sprite at cell ${cell}`)
  const [id, subjectIndex, caption] = row
  const subject = subjects[subjectIndex]?.[0]
  if (!Number.isSafeInteger(id) || subject === undefined || typeof caption !== 'string') {
    throw new Error(`Invalid caption metadata for cell ${cell}`)
  }
  return { cell, id, subject, caption }
}

async function loadTile(assets, key, tileCells) {
  const size = tileCells * SPRITE_SIZE
  const input = await assets.read(`l2/${key}.webp`)
  const { data, info } = await sharp(input, { limitInputPixels: size ** 2 })
    .toColourspace('srgb')
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  if (info.width !== size || info.height !== size || info.channels !== CHANNELS) throw new Error(`Invalid sprite tile ${key}`)
  return data
}

function copySprite(tile, position, tileCells, target, targetWidth, targetX, targetY) {
  const tileWidth = tileCells * SPRITE_SIZE
  const sourceX = position.x * SPRITE_SIZE
  const sourceY = position.y * SPRITE_SIZE
  for (let row = 0; row < SPRITE_SIZE; row++) {
    const source = ((sourceY + row) * tileWidth + sourceX) * CHANNELS
    const dest = ((targetY + row) * targetWidth + targetX) * CHANNELS
    tile.copy(target, dest, source, source + SPRITE_SIZE * CHANNELS)
  }
}

const png = (pixels, width, height) =>
  sharp(pixels, { raw: { width, height, channels: CHANNELS } })
    .png()
    .toBuffer()

export async function getSprite(atlas, cell, out) {
  const meta = await atlas.meta()
  const location = locate(meta, cell)
  const [{ subjects }, captions] = await Promise.all([atlas.subjects(), atlas.assets.json(`cap/${location.key}.json`)])
  const info = spriteInfo(subjects, captions, { cell, ...location }, meta.l2.cells)
  if (!out) return info

  const pixels = Buffer.alloc(SPRITE_SIZE ** 2 * CHANNELS)
  copySprite(await loadTile(atlas.assets, location.key, meta.l2.cells), location, meta.l2.cells, pixels, SPRITE_SIZE, 0, 0)
  const image = await png(pixels, SPRITE_SIZE, SPRITE_SIZE)
  await mkdir(dirname(resolve(out)), { recursive: true })
  await writeFile(out, image)
  return { ...info, output: out }
}

export async function renderSheet(atlas, hits, columns) {
  if (!hits.length) throw new Error('No matching sprites. Try search with a known subject or fewer restrictions before exporting a sheet.')
  const [meta, { subjects }] = await Promise.all([atlas.meta(), atlas.subjects()])
  const width = Math.min(columns, hits.length) * SPRITE_SIZE
  const height = Math.ceil(hits.length / columns) * SPRITE_SIZE
  const pixels = Buffer.alloc(width * height * CHANNELS)
  const sprites = new Array(hits.length)
  const byTile = new Map()
  for (const [index, { cell }] of hits.entries()) {
    const location = locate(meta, cell)
    if (!byTile.has(location.key)) byTile.set(location.key, [])
    byTile.get(location.key).push({ ...location, cell, index })
  }

  const tiles = [...byTile]
  for (let offset = 0; offset < tiles.length; offset += TILE_CONCURRENCY) {
    await Promise.all(
      tiles.slice(offset, offset + TILE_CONCURRENCY).map(async ([key, positions]) => {
        const [captions, tile] = await Promise.all([atlas.assets.json(`cap/${key}.json`), loadTile(atlas.assets, key, meta.l2.cells)])
        for (const position of positions) {
          const x = (position.index % columns) * SPRITE_SIZE
          const y = Math.floor(position.index / columns) * SPRITE_SIZE
          const info = spriteInfo(subjects, captions, position, meta.l2.cells)
          sprites[position.index] = { ...info, x, y, width: SPRITE_SIZE, height: SPRITE_SIZE }
          copySprite(tile, position, meta.l2.cells, pixels, width, x, y)
        }
      }),
    )
  }

  return { image: await png(pixels, width, height), width, height, sprites }
}

export async function writeSheet(atlas, hits, columns, out) {
  const { image, width, height, sprites } = await renderSheet(atlas, hits, columns)
  const manifest = out.replace(/\.png$/i, '.json')
  await mkdir(dirname(resolve(out)), { recursive: true })
  await writeFile(out, image)
  await writeFile(manifest, `${JSON.stringify({ image: out, width, height, sprites }, null, 2)}\n`)
  return { image: out, manifest, width, height, sprites }
}
