import { emergence } from './lands'

export type Sample = [index: number, cell: number, region: number]
/** Each 16px sprite is stored with a one-pixel margin for its outline. */
export const STAMP = 18
const COLUMNS = 64
/** Pixels between two small sprites. Most art leaves a margin inside its own 16. */
const GAP = 15
/** Pixels from a sprite's centre to the shore, so that the coast stays readable. */
const SMALL_SHORE = 5
const LARGE_SHORE = 15
/** Pixels between two large sprites, to spread them over all the lands. */
const LARGE_GAP = 60

/**
 * The real sprites scattered over the continents, each at the cell it occupies on the map.
 * A dark outline is baked in once, so a frame is nothing but plain image copies.
 * `shore` is the distance to the sea in map cells. An empty `grid` has not arrived yet, and the
 * sheet is taken at its word until it has.
 */
export function createStamps(
  sheet: ImageBitmap,
  samples: Sample[],
  grid: Int32Array,
  regions: Uint8Array,
  width: number,
  shore: (x: number, y: number) => number,
) {
  const capacity = Math.floor((sheet.width * sheet.height) / 256)
  const slots: number[] = []
  samples.forEach(([index, cell], slot) => {
    // A stale sheet must not put a sprite where the map holds a different one.
    if (slot < capacity && cell >= 0 && (!grid.length || grid[index] === cell)) slots.push(slot)
  })
  const count = slots.length
  const xs = Float32Array.from(slots, (slot) => (samples[slot][0] % width) + 0.5)
  const ys = Float32Array.from(slots, (slot) => Math.floor(samples[slot][0] / width) + 0.5)
  const region = Uint8Array.from(slots, (slot) => regions[samples[slot][0]])
  const cells = Int32Array.from(slots, (slot) => samples[slot][1])
  const inland = Float32Array.from(slots, (_, i) => shore(xs[i], ys[i]))

  const layer = () => {
    const canvas = document.createElement('canvas')
    canvas.width = COLUMNS * STAMP
    canvas.height = Math.max(1, Math.ceil(count / COLUMNS)) * STAMP
    return { canvas, ctx: canvas.getContext('2d')! }
  }
  const silhouette = (source: HTMLCanvasElement, color: string) => {
    const { canvas, ctx } = layer()
    ctx.drawImage(source, 0, 0)
    ctx.globalCompositeOperation = 'source-in'
    ctx.fillStyle = color
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    return canvas
  }
  const packed = layer()
  slots.forEach((slot, i) => {
    const x = (i % COLUMNS) * STAMP + 1,
      y = Math.floor(i / COLUMNS) * STAMP + 1
    packed.ctx.drawImage(sheet, (slot % 64) * 16, Math.floor(slot / 64) * 16, 16, 16, x, y, 16, 16)
  })
  const ink = silhouette(packed.canvas, '#080a1c')
  const image = layer()
  for (const [dx, dy] of [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [1, 1],
  ])
    image.ctx.drawImage(ink, dx, dy)
  image.ctx.drawImage(packed.canvas, 0, 0)
  const { data } = image.ctx.getImageData(0, 0, image.canvas.width, image.canvas.height)
  const solid = new Uint8Array(data.length / 4)
  for (let i = 0; i < solid.length; i++) solid[i] = Number(data[i * 4 + 3] > 127)

  const source = (i: number) => [(i % COLUMNS) * STAMP, Math.floor(i / COLUMNS) * STAMP] as const
  function build(big: number, home: number) {
    // Large sprites need solid ground on every side and some distance from each other.
    const chosen: number[] = []
    for (let i = 0; i < count && chosen.length < big; i++) {
      if (inland[i] * home < LARGE_SHORE) continue
      if (chosen.every((j) => Math.max(Math.abs(xs[i] - xs[j]), Math.abs(ys[i] - ys[j])) * home >= LARGE_GAP)) chosen.push(i)
    }
    const first = new Set(chosen)
    const order = [...chosen, ...slots.map((_, i) => i).filter((i) => !first.has(i))]
    const levels = emergence(
      order.map((i) => xs[i]),
      order.map((i) => ys[i]),
      chosen.length,
      GAP,
      order.map((i, k) => (k < chosen.length ? 0 : SMALL_SHORE / Math.max(0.5, inland[i]))),
    )
    return { order, large: chosen.length, levels }
  }
  let scale = 0
  let arrangement: ReturnType<typeof build> = { order: [], large: 0, levels: new Float32Array() }
  return {
    count,
    xs,
    ys,
    region,
    cells,
    image: image.canvas,
    glow: silhouette(image.canvas, '#fff4d6'),
    source,
    /**
     * The drawing order for a map that opens at scale `home`, most important first.
     * The first `large` sprites are twice the size, and each one shows from its own level on.
     */
    arrange(big: number, home: number) {
      if (home !== scale) {
        scale = home
        arrangement = build(big, home)
      }
      return arrangement
    },
    /** Whether a point of the stamp, from 0 to 1 on both axes, is painted. */
    covers(i: number, u: number, v: number) {
      if (u < 0 || v < 0 || u >= 1 || v >= 1) return false
      const [x, y] = source(i)
      return solid[(y + Math.floor(v * STAMP)) * COLUMNS * STAMP + x + Math.floor(u * STAMP)] === 1
    },
  }
}
