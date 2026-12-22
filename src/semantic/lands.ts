// The five continents, and the layout rules shared by their labels and sprites.
// Nothing here touches the DOM, so scripts/test-islands.mjs can import it directly.

// CONTINENTS in pipeline/landscape/world.py, in catalog order.
const owner = [0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4]
export const islandOf = (region: number) => owner[region] ?? -1

export const islands = [
  { key: 'explore.island0', hue: '#ff9a6b' },
  { key: 'explore.island1', hue: '#7fd0ff' },
  { key: 'explore.island2', hue: '#8be08f' },
  { key: 'explore.island3', hue: '#ffc95c' },
  { key: 'explore.island4', hue: '#d9a0ff' },
] as const

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}
/** A label by its centre and half size. */
export interface Box {
  x: number
  y: number
  rx: number
  ry: number
}

/** Push labels apart, out of the reserved areas and into the frame, moving each as little as possible. */
export function settle(boxes: Box[], frame: Rect, reserved: Rect[] = []) {
  const placed = boxes.map((box) => ({ ...box }))
  for (let round = 0; round < 80; round++) {
    let moved = false
    placed.forEach((a, i) => {
      for (const b of placed.slice(i + 1)) {
        const dx = b.x - a.x,
          dy = b.y - a.y
        const ox = a.rx + b.rx - Math.abs(dx),
          oy = a.ry + b.ry - Math.abs(dy)
        if (ox <= 0.01 || oy <= 0.01) continue
        moved = true
        if (ox < oy) {
          const push = (ox / 2) * (dx < 0 ? -1 : 1)
          a.x -= push
          b.x += push
        } else {
          const push = (oy / 2) * (dy < 0 ? -1 : 1)
          a.y -= push
          b.y += push
        }
      }
      for (const r of reserved) {
        const left = a.x + a.rx - r.left,
          right = r.right - (a.x - a.rx),
          up = a.y + a.ry - r.top,
          down = r.bottom - (a.y - a.ry)
        const least = Math.min(left, right, up, down)
        if (least <= 0.01) continue
        moved = true
        if (least === left) a.x -= left
        else if (least === right) a.x += right
        else if (least === up) a.y -= up
        else a.y += down
      }
      a.x = Math.max(frame.left + a.rx, Math.min(a.x, frame.right - a.rx))
      a.y = Math.max(frame.top + a.ry, Math.min(a.y, frame.bottom - a.ry))
    })
    if (!moved) break
  }
  return placed
}

/**
 * The camera scale at which each sprite first has room, in order of priority.
 *
 * A sprite waits until it is clear of every earlier sprite that is already on the map, and never
 * disappears again while zooming in. The map therefore fills up steadily instead of reshuffling.
 * The first `large` sprites are drawn at twice the size. `least` can hold sprites back further.
 */
export function emergence(xs: ArrayLike<number>, ys: ArrayLike<number>, large: number, size = 16, least?: ArrayLike<number>) {
  // Small sprites further apart than this never touch at any scale the map opens at.
  const reach = size / 0.16
  const levels = new Float32Array(xs.length)
  const buckets = new Map<number, number[]>()
  const key = (x: number, y: number) => Math.floor(x / reach) * 4096 + Math.floor(y / reach)
  for (let i = 0; i < xs.length; i++) {
    let level = least?.[i] ?? 0
    const clear = (j: number) => {
      const gap = i < large ? size * 2 : j < large ? size * 1.5 : size
      const need = gap / Math.max(Math.abs(xs[i] - xs[j]), Math.abs(ys[i] - ys[j]))
      // An earlier sprite only counts while it is on the map itself.
      if (need > level && need > levels[j]) level = need
    }
    for (let j = 0; j < Math.min(i, large); j++) clear(j)
    if (i >= large) {
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++) {
          for (const j of buckets.get(key(xs[i] + dx * reach, ys[i] + dy * reach)) ?? []) clear(j)
        }
      const home = key(xs[i], ys[i])
      const bucket = buckets.get(home)
      if (bucket) bucket.push(i)
      else buckets.set(home, [i])
    }
    levels[i] = level
  }
  return levels
}
