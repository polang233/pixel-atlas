import sharp from 'sharp'

const dimension = 256
const tileCells = 16
const px = 16
const side = 32
export const searchPath = 'semantic/search'
export const generation = 'v1-123456abcdef'
export const manifestPath = `${searchPath}/manifest.json`

const vectors = [
  { cell: 0, subject: 0, vector: [127, 0] },
  { cell: 1, subject: 0, vector: [124, 13] },
  { cell: 2, subject: 0, vector: [107, 38] },
  { cell: 17, subject: 1, vector: [0, 127] },
]

function shardBuffer(rows) {
  const count = rows.length
  const buffer = Buffer.alloc(count * (12 + dimension))
  for (const [i, { cell, subject, vector }] of rows.entries()) {
    buffer.writeUInt32LE(cell, 4 * i)
    buffer.writeUInt32LE(subject, 4 * (i + count))
    buffer.writeFloatLE(1 / Math.hypot(...vector), 4 * (i + 2 * count))
    for (const [j, value] of vector.entries()) buffer.writeInt8(value, 12 * count + dimension * i + j)
  }
  return buffer
}

async function images() {
  const red = { r: 255, g: 0, b: 0, alpha: 1 }
  const blue = { r: 0, g: 0, b: 255, alpha: 1 }
  const tile = (background) =>
    sharp({ create: { width: 256, height: 256, channels: 4, background } })
      .webp({ lossless: true })
      .toBuffer()
  const [redTile, blueTile, overview] = await Promise.all([
    tile(red),
    tile(blue),
    sharp({ create: { width: side, height: side, channels: 4, background: red } })
      .png()
      .toBuffer(),
  ])
  return [
    ['l2/0_0.webp', redTile],
    ['l2/1_0.webp', blueTile],
    ['overview.png', overview],
  ]
}

export async function fixtureAssets() {
  const assets = new Map(await images())
  const json = (path, value) => assets.set(path, Buffer.from(JSON.stringify(value)))
  json('meta.json', { side, count: vectors.length, l2: { cells: tileCells, px } })
  json('subjects.json', [
    ['slime', 3],
    ['satellite', 1],
  ])
  const groups = [new Array(tileCells ** 2).fill(null), new Array(tileCells ** 2).fill(null)]
  const cells = Buffer.alloc(4 * vectors.length)
  const locations = Buffer.alloc(side ** 2 * 4, 255)
  for (const [row, { cell, subject }] of vectors.entries()) {
    cells.writeUInt32LE(cell, row * 4)
    const shard = subject === 0 ? 0 : 1
    const offset = subject === 0 ? row : 0
    locations.writeUInt32LE((shard << 20) | offset, cell * 4)
    groups[Math.floor(cell / tileCells)][cell % tileCells] = [row + 100, subject, `Caption for cell ${cell}`]
  }
  for (const [tile, captions] of groups.entries()) json(`cap/${tile}_0.json`, captions)
  assets.set('cells.bin', cells)

  const sizes = new Array(4096).fill(0)
  sizes[0] = 3
  sizes[1] = 1
  const manifest = { version: 1, generation, dimension, count: vectors.length, cellCount: side ** 2, subjects: ['slime', 'satellite'], sizes }
  json(manifestPath, manifest)
  const index = `${searchPath}/${generation}`
  json(`${index}/words.json`, { words: ['slime', 'satellite'], aliases: { 史莱姆: 'slime' }, styles: { space: 2 } })
  const words = Buffer.alloc(dimension * 3)
  words[0] = 127
  words[dimension + 1] = 127
  words[dimension * 2 + 1] = 127
  assets.set(`${index}/words.bin`, words)
  const centroids = Buffer.alloc(4096 * (4 + dimension))
  centroids.writeFloatLE(1 / 127, 0)
  centroids.writeFloatLE(1 / 127, 4)
  centroids[4096 * 4] = 127
  centroids[4096 * 4 + dimension + 1] = 127
  assets.set(`${index}/centroids.bin`, centroids)
  assets.set(`${index}/cells/0.bin`, locations)
  assets.set(`${index}/shards/0.bin`, shardBuffer(vectors.slice(0, 3)))
  assets.set(`${index}/shards/1.bin`, shardBuffer(vectors.slice(3)))
  json(`${index}/locks/0.json`, [[[0, 3]], [[1, 1]]])
  return assets
}
