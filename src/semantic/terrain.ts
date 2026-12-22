import { islandOf, islands } from './lands'

// The painted continents, set in the colour planet's sea: a dark outline, a line of
// sand, stepped shallows and a little foam, all in the same chunky blocks.

const SEA = 255
/** Map cells per block of coastline, about three CSS pixels on the opening view. */
const BLOCK = 6
/** Blocks of open water kept around the map. */
const WATER = 14
/** Map cells per texel of the region masks. */
const TEXEL = 2
export const FOAM_FRAMES = 5

type RGB = readonly [number, number, number]
const outline: RGB = [10, 13, 33]
const sand: RGB = [230, 207, 143]
const shallows: RGB[] = [
  [115, 209, 204],
  [79, 173, 199],
  [61, 145, 189],
]
const shelf: RGB = [51, 128, 179]
const foam: RGB = [232, 245, 255]
const ripple: RGB = [179, 237, 235]
const cream: RGB = [255, 244, 214]

interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

function blank(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return { canvas, ctx: canvas.getContext('2d')! }
}
function ink({ data }: ImageData, i: number, [r, g, b]: RGB, alpha = 255, shade = 1) {
  data[i * 4] = r * shade
  data[i * 4 + 1] = g * shade
  data[i * 4 + 2] = b * shade
  data[i * 4 + 3] = alpha
}
function toCanvas(image: ImageData) {
  const { canvas, ctx } = blank(image.width, image.height)
  ctx.putImageData(image, 0, 0)
  return canvas
}
/** The map in cells. A preview of the painting has fewer pixels than that. */
interface Size {
  width: number
  height: number
}
/** How much of each cell of a w by h grid the land covers, 0 to 255. */
function coverage(land: ImageBitmap, { width, height }: Size, w: number, h: number, pad: number, cell: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(land, pad, pad, width / cell, height / cell)
  return ctx.getImageData(0, 0, w, h).data
}
function hash(x: number, y: number) {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return v - Math.floor(v)
}

/** Spread a 3-4 chamfer distance from every zero, in thirds of a cell of the w by h grid. */
function chamfer(distance: Uint16Array, w: number, h: number) {
  for (const s of [1, -1]) {
    const from = s > 0 ? w + 1 : w * h - w - 2
    for (let i = from; i > w && i < w * h - w - 1; i += s) {
      if (distance[i])
        distance[i] = Math.min(distance[i], distance[i - s] + 3, distance[i - w * s] + 3, distance[i - (w + 1) * s] + 4, distance[i - (w - 1) * s] + 4)
    }
  }
}

function coast(land: ImageBitmap, size: Size) {
  const w = Math.ceil(size.width / BLOCK) + 2 * WATER,
    h = Math.ceil(size.height / BLOCK) + 2 * WATER
  const cover = coverage(land, size, w, h, WATER, BLOCK)
  // From the shore out to sea.
  const distance = new Uint16Array(w * h).fill(9999)
  for (let i = 0; i < distance.length; i++) if (cover[i * 4 + 3] > 110) distance[i] = 0
  chamfer(distance, w, h)
  const water = new ImageData(w, h)
  const rim = new ImageData(w, h)
  const waves = Array.from({ length: FOAM_FRAMES }, () => new ImageData(w, h))
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      if (!distance[i]) {
        ink(water, i, outline)
        if (distance[i - 1] || distance[i + 1] || distance[i - w] || distance[i + w]) ink(rim, i, outline, 215)
        continue
      }
      const d = distance[i] / 3
      const mx = (x - WATER) * BLOCK,
        my = (y - WATER) * BLOCK
      // Capes and bays are drawn in the water, as shallows of uneven width.
      const cape = 0.5 + 0.5 * Math.sin(mx * 0.009 + Math.sin(my * 0.007) * 2.2)
      const beach = 1.1 + 0.8 * cape
      const shoal = beach + 1.2 + 7 * cape * cape
      const checker = (x + y) % 2 ? 0.95 : 1
      if (d <= beach) ink(water, i, sand, 255, checker)
      else if (d < shoal) {
        const k = (d - beach) / (shoal - beach)
        ink(water, i, shallows[k < 0.42 ? 0 : k < 0.8 ? 1 : 2], 255, checker)
      } else {
        const step = Math.floor((d - shoal) / 1.8)
        if (step < 4) ink(water, i, shelf, 255 * (1 - step / 4) * 0.92, checker)
      }
      if (d <= beach || d > shoal + 3) continue
      const surf = d < beach + 1.2
      const speck = hash(x >> 1, y) > 0.965
      waves.forEach((wave, frame) => {
        if (surf ? (x + y + frame) % FOAM_FRAMES < 2 : speck && (x + frame) % FOAM_FRAMES < 2) ink(wave, i, surf ? foam : ripple)
      })
    }
  }
  return {
    area: [-WATER * BLOCK, -WATER * BLOCK, w * BLOCK, h * BLOCK] as const,
    water: toCanvas(water),
    rim: toCanvas(rim),
    waves: waves.map(toCanvas),
  }
}

/** The painted map leans grey. Deepen it towards the planet's stronger colours. */
function grade(land: ImageBitmap, { width }: Size) {
  const { canvas, ctx } = blank(land.width, land.height)
  ctx.drawImage(land, 0, 0)
  ctx.globalCompositeOperation = 'overlay'
  ctx.globalAlpha = 0.4
  ctx.drawImage(land, 0, 0)
  ctx.globalCompositeOperation = 'screen'
  ctx.globalAlpha = 0.16
  ctx.drawImage(land, 0, 0)
  // Half and quarter copies keep the zoomed-out view smooth and cheap to draw.
  const sizes = [canvas]
  if (land.width < width) return sizes
  for (const scale of [2, 4]) {
    const small = blank(Math.ceil(land.width / scale), Math.ceil(land.height / scale))
    small.ctx.imageSmoothingQuality = 'high'
    small.ctx.drawImage(canvas, 0, 0, small.canvas.width, small.canvas.height)
    sizes.push(small.canvas)
  }
  return sizes
}

/** The land and its coast, which need nothing but the painting or a preview of it. */
export const createGround = (land: ImageBitmap, size: Size) => ({ land: grade(land, size), coast: coast(land, size) })

/** Where the regions lie on that land. */
export function createTerrain(land: ImageBitmap, regions: Uint8Array, size: Size) {
  // One texel of water all round lets every neighbour test skip its bounds check.
  const w = Math.ceil(size.width / TEXEL) + 2,
    h = Math.ceil(size.height / TEXEL) + 2
  const cover = coverage(land, size, w, h, 1, TEXEL)
  const ids = new Uint8Array(w * h).fill(SEA)
  const boxes = Array.from({ length: 24 }, (): Bounds => ({ left: w, top: h, right: -1, bottom: -1 }))
  const middle = islands.map(() => ({ x: 0, y: 0, n: 0 }))
  for (let y = 1; y < h - 1; y++) {
    const row = Math.min(size.height - 1, (y - 1) * TEXEL + TEXEL / 2) * size.width
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const id = regions[row + Math.min(size.width - 1, (x - 1) * TEXEL + TEXEL / 2)]
      if (id >= boxes.length || cover[i * 4 + 3] < 96) continue
      ids[i] = id
      const box = boxes[id]
      box.left = Math.min(box.left, x)
      box.top = Math.min(box.top, y)
      box.right = Math.max(box.right, x)
      box.bottom = Math.max(box.bottom, y)
      const centre = middle[islandOf(id)]
      centre.x += x
      centre.y += y
      centre.n++
    }
  }

  // From the shore inland, to keep sprites off the coastline.
  const inland = Uint16Array.from(ids, (id) => (id === SEA ? 0 : 9999))
  chamfer(inland, w, h)

  // One night-blue mask per region dims whatever is out of focus.
  const patches = boxes.map((b) => (b.right < 0 ? null : new ImageData(b.right - b.left + 1, b.bottom - b.top + 1)))
  const frontier = new ImageData(w, h)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x,
        id = ids[i]
      if (id === SEA) continue
      const patch = patches[id]!
      ink(patch, (y - boxes[id].top) * patch.width + x - boxes[id].left, outline)
      const right = ids[i + 1],
        below = ids[i + w]
      const edge = (right !== id && right !== SEA) || (below !== id && below !== SEA)
      if (edge && ((x + y) >> 1) % 4 < 2) ink(frontier, i, cream, 220)
    }
  }
  const cells = (v: number) => (v - 1) * TEXEL
  const masks = patches.map((patch, id) =>
    patch
      ? {
          image: toCanvas(patch),
          area: [cells(boxes[id].left), cells(boxes[id].top), patch.width * TEXEL, patch.height * TEXEL] as const,
        }
      : null,
  )

  /** The exact border as closed loops in map cells, for a crisp stroke at any zoom. */
  function trace(inside: (id: number) => boolean, { left, top, right, bottom }: Bounds) {
    const path = new Path2D()
    const stride = w + 1
    const next = new Map<number, number[]>()
    const edge = (a: number, b: number) => {
      const list = next.get(a)
      if (list) list.push(b)
      else next.set(a, [b])
    }
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const i = y * w + x
        if (!inside(ids[i])) continue
        const a = y * stride + x
        if (!inside(ids[i - w])) edge(a, a + 1)
        if (!inside(ids[i + 1])) edge(a + 1, a + 1 + stride)
        if (!inside(ids[i + w])) edge(a + 1 + stride, a + stride)
        if (!inside(ids[i - 1])) edge(a + stride, a)
      }
    }
    for (const [start, exits] of next) {
      while (exits.length) {
        let at = start,
          heading = 0
        do {
          const to = next.get(at)!.pop()!
          if (to - at !== heading) {
            const x = cells(at % stride),
              y = cells(Math.floor(at / stride))
            if (heading) path.lineTo(x, y)
            else path.moveTo(x, y)
            heading = to - at
          }
          at = to
        } while (at !== start)
        path.closePath()
      }
    }
    return path
  }
  const united = (list: Bounds[]) =>
    list.reduce((a, b) => ({
      left: Math.min(a.left, b.left),
      top: Math.min(a.top, b.top),
      right: Math.max(a.right, b.right),
      bottom: Math.max(a.bottom, b.bottom),
    }))
  const islandBounds = islands.map((_, island) => united(boxes.filter((_, id) => islandOf(id) === island)))
  const paths = new Map<string, Path2D>()
  function cached(key: string, build: () => Path2D) {
    let path = paths.get(key)
    if (!path) {
      path = build()
      paths.set(key, path)
    }
    return path
  }
  const toCells = (b: Bounds): Bounds => ({ left: cells(b.left), top: cells(b.top), right: cells(b.right + 1), bottom: cells(b.bottom + 1) })

  return {
    frontier: { image: toCanvas(frontier), area: [-TEXEL, -TEXEL, w * TEXEL, h * TEXEL] as const },
    masks,
    regionAt(x: number, y: number) {
      if (x < 0 || y < 0 || x >= size.width || y >= size.height) return -1
      const id = ids[(Math.floor(y / TEXEL) + 1) * w + Math.floor(x / TEXEL) + 1]
      return id === SEA ? -1 : id
    },
    /** Distance to the sea in map cells. */
    shoreAt: (x: number, y: number) => (inland[(Math.floor(y / TEXEL) + 1) * w + Math.floor(x / TEXEL) + 1] / 3) * TEXEL,
    regionBounds: boxes.map(toCells),
    islandBounds: islandBounds.map(toCells),
    islandCentre: middle.map(({ x, y, n }) => ({ x: cells(x / Math.max(1, n)), y: cells(y / Math.max(1, n)) })),
    regionPath: (id: number) => cached(`region${id}`, () => trace((v) => v === id, boxes[id])),
    islandPath: (id: number) => cached(`island${id}`, () => trace((v) => islandOf(v) === id, islandBounds[id])),
  }
}
