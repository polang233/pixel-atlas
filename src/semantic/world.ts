import { atlasFetch, loadMeta } from '../atlas'
import { sound } from '../audio'
import { formatInt, t } from '../i18n'
import { ownTouches } from '../touch'
import { reducedMotion } from '../types'
import { compressedAsset } from './assets'
import { glide, type View } from './camera'
import { type Box, islandOf, islands, type Rect, settle } from './lands'
import { createStamps, type Sample, STAMP } from './stamps'
import { createGround, createTerrain, FOAM_FRAMES } from './terrain'

export interface Region {
  id: number
  en: string
  zh: string
  x: number
  y: number
  count: number
  query: string
}
interface Meta {
  width: number
  height: number
  count: number
  regions: Region[]
}
type XY = { x: number; y: number }
type Layer = 'districts' | 'tiles'
export interface WorldHooks {
  inspect: (cell: number) => void
  query: (text: string) => void
  title: (region: Region) => string
  hover: (cell: number | undefined, point: XY) => void
  /** The regions are named and open to visits, everything has arrived, or something is missing. */
  progress: (stage: 'places' | 'ready' | 'error') => void
}
type Ground = ReturnType<typeof createGround>
type Stamps = ReturnType<typeof createStamps>

/** The map in cells until its own metadata says so. The preview has the same proportions. */
const MAP = { width: 2272, height: 1464 }
/** Milliseconds the regions wait for the painting before they settle for its preview. */
const GRACE = 250
/** Milliseconds for the painting to come up over its preview. */
const DEVELOP = 420
const MAX_SCALE = 64
const LOCATE_SCALE = 40
/** Milliseconds for the opening sprites to spread out from the centre. */
const REVEAL = 650
/** Milliseconds between two foam frames, about the pace of the colour planet. */
const TIDE = 450
const NIGHT = '#080a1c'
const GOLD = '#ffcc4d'
const CREAM = '#fff4d6'

const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max))
const approach = (ms: number, time: number) => (reducedMotion ? 1 : 1 - Math.exp(-ms / time))
const ignore = () => {}

/** Take a step once, however often it is asked for, and again only after it has failed. */
function once<T>(step: () => Promise<T>) {
  let job: Promise<T> | undefined
  return () => {
    job ??= step().catch((err) => {
      job = undefined
      throw err
    })
    return job
  }
}

async function get(path: string) {
  const r = await atlasFetch(`semantic/map/${path}`)
  if (!r.ok) throw new Error(`Map asset unavailable: ${path}`)
  return r
}
// Transpose the map on portrait screens, never the sprites inside a tile.
async function portraitTile(tile: ImageBitmap) {
  const scratch = document.createElement('canvas')
  scratch.width = scratch.height = tile.width
  const ctx = scratch.getContext('2d')!
  for (let y = 0; y < tile.height; y += 16) {
    for (let x = 0; x < tile.width; x += 16) ctx.drawImage(tile, x, y, 16, 16, y, x, 16, 16)
  }
  const rotated = await createImageBitmap(scratch)
  tile.close()
  return rotated
}
async function bitmap(path: string) {
  return createImageBitmap(await (await get(path)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
}

function bake<T>(build: () => T) {
  try {
    return build()
  } catch (err) {
    // The painted map alone is still a complete, clickable map.
    console.warn(err)
    return undefined
  }
}

/**
 * The map draws whatever it has. `preview` holds a small painting of the same land that ships with
 * the page. The painting itself, the regions, the sprites and the cells follow after `load()`.
 */
export function createWorld(canvas: HTMLCanvasElement, labels: HTMLElement, preview: HTMLElement | null, hooks: WorldHooks, { embedded = false } = {}) {
  const ctx = canvas.getContext('2d')!
  let meta: Meta = { ...MAP, count: 0, regions: [] }
  let side = 0
  /** The region of every map position. Empty until it arrives, like the two below. */
  let regions = new Uint8Array()
  /** The atlas cell at every map position, and the way back. */
  let grid = new Int32Array()
  let reverse = new Int32Array()
  let picture: ImageBitmap | undefined
  let ground: Ground | undefined
  /** The preview's ground stays underneath while the painting comes up. */
  let former: Ground | undefined
  let developed = 1
  let terrain: ReturnType<typeof createTerrain> | undefined
  let stamps: Stamps | undefined

  // ---- camera ----------------------------------------------------------------------------
  let portrait = false
  let cols = meta.width,
    rows = meta.height
  let width = 0,
    height = 0
  /** The part of the canvas left clear by the interface, and its centre. */
  let frame: Rect = { left: 0, top: 0, right: 0, bottom: 0 }
  let mid: XY = { x: 0, y: 0 }
  /** Where the label container starts inside the canvas. */
  let origin: XY = { x: 0, y: 0 }
  let home = 1,
    districtScale = 2,
    fullScale = 8
  let view: View = { x: cols / 2, y: rows / 2, z: 1 }
  let flight: { to: View; start: number; path: ReturnType<typeof glide> } | undefined
  let goal: { z: number; at: XY; map: XY } | undefined
  let drift: XY = { x: 0, y: 0 }

  // ---- what is on the map ----------------------------------------------------------------
  let chosen = -1
  let markers: number[] = []
  let marked = 0
  let hits: Set<number> | undefined
  /** `stamp` is the scattered sprite under the pointer, if `cell` was found through one. */
  let hover = { island: -1, region: -1, cell: -1, stamp: -1 }
  /** What to mark and where to fly once the grid tells where the cells are. */
  let asked: number[] = []
  let wanted = -1
  let lit = new Float32Array()
  let dim = new Float32Array()
  let presence = new Float32Array()
  let arrangement: ReturnType<Stamps['arrange']> = { order: [], large: 0, levels: new Float32Array() }
  /** 1 once search results cover the explore map: only quiet land and water stay. */
  let veil = 0
  let reveal = reducedMotion ? Infinity : 0
  let covers: Box[] = []
  // Explore covers the map with results. The embedded map stays interactive.
  const blocked = () => !embedded && (!!hits || asked.length > 0)

  /** 0 continents, 1 regions, 2 one sprite per block of cells, 3 every sprite. */
  const level = (z = view.z) => (z >= fullScale ? 3 : z >= districtScale ? 2 : z >= home * 1.4 ? 1 : 0)
  const offset = () => ({ x: Math.round(mid.x - view.x * view.z), y: Math.round(mid.y - view.y * view.z) })
  const indexAt = (x: number, y: number) => {
    if (x < 0 || x >= cols || y < 0 || y >= rows) return -1
    return portrait ? Math.floor(x) * meta.width + Math.floor(y) : Math.floor(y) * meta.width + Math.floor(x)
  }
  const turn = ({ x, y }: XY) => (portrait ? { x: y, y: x } : { x, y })
  const turnRect = (r: Rect): Rect => (portrait ? { left: r.top, top: r.left, right: r.bottom, bottom: r.right } : r)
  const project = (i: number) => turn({ x: (i % meta.width) + 0.5, y: Math.floor(i / meta.width) + 0.5 })
  const toScreen = (p: XY) => {
    const o = offset()
    return { x: o.x + p.x * view.z, y: o.y + p.y * view.z }
  }
  const toMap = (p: XY) => ({ x: view.x + (p.x - mid.x) / view.z, y: view.y + (p.y - mid.y) / view.z })
  const regionOf = (cell: number): Region | undefined => meta.regions[regions[reverse[cell]]]
  function regionAt(p: XY) {
    const { x, y } = turn(p)
    if (terrain) return terrain.regionAt(x, y)
    const id = regions[indexAt(p.x, p.y)]
    return id < meta.regions.length ? id : -1
  }
  function cellPoint(cell: number) {
    const index = reverse[cell]
    if (!(index >= 0)) return { ...mid }
    const { x, y } = toScreen(project(index))
    return { x: Math.round(x), y: Math.round(y) }
  }
  /** Pan freely when close, and settle into the middle on the way back out. */
  function bound({ x, y, z }: View): View {
    const scale = clamp(z, home, MAX_SCALE)
    const slack = Math.min(1, 2.2 * (1 - home / scale)) / 2
    return {
      x: clamp(x, cols * (0.5 - slack), cols * (0.5 + slack)),
      y: clamp(y, rows * (0.5 - slack), rows * (0.5 + slack)),
      z: scale,
    }
  }

  let paused = embedded
  let request = 0
  let rest = 0
  let last = 0
  let moving = false
  let landing = false
  function wake() {
    if (paused || request) return
    clearTimeout(rest)
    request = requestAnimationFrame(tick)
  }
  function halt() {
    wanted = -1
    flight = goal = undefined
    drift = { x: 0, y: 0 }
    landing = false
  }
  function fly(to: View, quiet = false) {
    halt()
    setHover()
    hooks.hover(undefined, { x: 0, y: 0 })
    const target = bound(to)
    if (reducedMotion) view = target
    else {
      const path = glide(view, target, frame.right - frame.left)
      flight = { to: target, start: performance.now(), path }
      landing = !quiet
      if (!quiet) sound.whoosh(path.duration / 1000, target.z > view.z)
    }
    wake()
  }
  const flyHome = () => fly({ x: cols / 2, y: rows / 2, z: home })
  function zoom(factor: number, at = mid) {
    const z = clamp((goal?.z ?? view.z) * factor, home, MAX_SCALE)
    halt()
    setHover()
    goal = { z, at, map: toMap(at) }
    if (reducedMotion) advance(0, 0)
    wake()
  }
  /** Move the camera by one frame. Returns whether it is still under way. */
  function advance(now: number, ms: number) {
    if (flight) {
      const u = (now - flight.start) / flight.path.duration
      view = flight.path.at(u)
      if (u >= 1) flight = undefined
      return !!flight
    }
    if (goal) {
      const left = Math.log(goal.z / view.z)
      const z = Math.abs(left) < 0.003 ? goal.z : view.z * Math.exp(left * approach(ms, 75))
      view = bound({ x: goal.map.x - (goal.at.x - mid.x) / z, y: goal.map.y - (goal.at.y - mid.y) / z, z })
      if (z === goal.z) goal = undefined
      return !!goal
    }
    if (pointers.size || (!drift.x && !drift.y)) return false
    view = bound({ x: view.x - (drift.x * ms) / view.z, y: view.y - (drift.y * ms) / view.z, z: view.z })
    const keep = Math.exp(-ms / 150)
    drift = { x: drift.x * keep, y: drift.y * keep }
    if (Math.hypot(drift.x, drift.y) < 0.02) drift = { x: 0, y: 0 }
    return !!(drift.x || drift.y)
  }
  function tick(now: number) {
    request = 0
    if (paused) return
    const ms = clamp(now - last, 0, 50)
    last = now
    const before = view
    const active = advance(now, ms)
    if (ms) {
      const pan = (Math.hypot(view.x - before.x, view.y - before.y) * view.z) / Math.max(1, width)
      const speed = Math.abs(Math.log(view.z / before.z)) * 0.35 + pan * 0.4
      if (speed || moving) {
        sound.set('wind', Math.min(1, (speed / ms) * 1000 * 0.6))
        sound.set('pitch', Math.min(1, Math.log(view.z / home) / Math.log(MAX_SCALE / home)))
      }
    }
    if (moving && !active) {
      sound.set('wind', 0)
      if (landing) sound.arrive(level())
      landing = false
      // The map has moved under a still pointer.
      if (mouse) point(mouse)
    }
    moving = active
    const busy = draw(now, ms)
    if (active || busy) wake()
    else if (!reducedMotion && !blocked()) rest = window.setTimeout(wake, TIDE)
  }

  function resize() {
    if (paused) return
    const ratio = view.z / home
    const box = canvas.getBoundingClientRect()
    width = canvas.width = canvas.clientWidth
    height = canvas.height = canvas.clientHeight
    if (!width || !height) return
    if (embedded) {
      const free = labels.getBoundingClientRect()
      origin = { x: free.left - box.left, y: free.top - box.top }
      frame = { left: origin.x, top: origin.y, right: origin.x + free.width, bottom: origin.y + free.height }
    } else {
      const [top, bottom] = height <= 520 ? [96, 58] : width < 760 ? [142, 122] : [96, 110]
      frame = { left: 0, top, right: width, bottom: height - bottom }
    }
    const w = Math.max(80, frame.right - frame.left),
      h = Math.max(80, frame.bottom - frame.top)
    mid = { x: frame.left + w / 2, y: frame.top + h / 2 }
    const upright = embedded ? w < h * 0.82 : width < height * 0.82
    // Closing a phone keyboard resizes the page just as a flight sets off. Carry on to the same place.
    let ahead = flight?.to
    const next = wanted
    halt()
    wanted = next
    if (portrait !== upright) {
      portrait = upright
      cols = portrait ? meta.height : meta.width
      rows = portrait ? meta.width : meta.height
      view = { x: view.y, y: view.x, z: view.z }
      if (ahead) ahead = { x: ahead.y, y: ahead.x, z: ahead.z }
    }
    const before = home
    home = Math.max(0.02, Math.min((w - 16) / cols, (h - 8) / rows))
    districtScale = Math.max(2, home * 2.6)
    fullScale = clamp(width / 120, 8, 16)
    view = bound({ ...view, z: home * ratio })
    arrange()
    measured = false
    // Setting the size cleared the canvas. Paint again before the browser shows it.
    draw(performance.now(), 0)
    if (ahead) fly({ ...ahead, z: ahead.z === LOCATE_SCALE ? ahead.z : (ahead.z * home) / before }, true)
    wake()
  }
  /** Follow the interface to a new frame in one movement, from the picture on screen. */
  function refit() {
    if (paused || !width) return
    const from = view,
      was = mid,
      upright = portrait,
      next = wanted
    resize()
    const to = flight?.to ?? view
    if (reducedMotion || portrait !== upright || !width) return
    view = { x: from.x + (mid.x - was.x) / from.z, y: from.y + (mid.y - was.y) / from.z, z: from.z }
    fly(to, true)
    wanted = next
    draw(performance.now(), 0)
  }
  function arrange() {
    // Sprites of a map without a size on screen would be spread at a meaningless scale.
    if (stamps && width) arrangement = stamps.arrange(clamp(Math.round((meta.count * home * home) / 6500), 5, 64), home)
  }

  // ---- places ----------------------------------------------------------------------------
  let islandBounds: Rect[] = []
  /** Where each continent's name goes, on a wide and on an upright map. */
  let shores: XY[][] = []
  /** Measure the continents on the terrain at hand. */
  function survey() {
    const land = terrain
    islandBounds = islands.map((_, id): Rect => {
      if (land) return land.islandBounds[id]
      const members = meta.regions.filter((r) => islandOf(r.id) === id)
      return {
        left: Math.min(...members.map((r) => r.x)) - 60,
        top: Math.min(...members.map((r) => r.y)) - 60,
        right: Math.max(...members.map((r) => r.x)) + 60,
        bottom: Math.max(...members.map((r) => r.y)) + 60,
      }
    })
    // The name sits on the southern shore, half over the water, clear of most sprites.
    shores = islandBounds.map((r, id) =>
      [false, true].map((upright) => {
        const c = land?.islandCentre[id] ?? { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }
        const at = { ...c }
        const axis = upright ? 'x' : 'y'
        if (land) {
          at[axis] = upright ? r.right : r.bottom
          while (at[axis] > c[axis] && islandOf(land.regionAt(at.x, at.y)) !== id) at[axis] -= 2
        }
        return at
      }),
    )
  }
  const fit = (r: Rect) => Math.min((frame.right - frame.left) / (r.right - r.left), (frame.bottom - frame.top) / (r.bottom - r.top)) * 0.92
  function visit(id: number) {
    canvas.focus({ preventScroll: true })
    const r = turnRect(islandBounds[id])
    // Stop on the layer with region names, even where a wide screen could fit the next one.
    fly({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, z: clamp(fit(r), home * 1.65, districtScale * 0.86) })
  }
  function dive(id: number, at: XY) {
    const least = districtScale * 1.12
    const bounds = terrain && turnRect(terrain.regionBounds[id])
    const z = bounds ? fit(bounds) : 0
    if (bounds && z >= least) fly({ x: (bounds.left + bounds.right) / 2, y: (bounds.top + bounds.bottom) / 2, z: Math.min(z, fullScale * 0.7) })
    else fly({ ...at, z: least })
  }

  function setHover(island = -1, region = -1, cell = -1, stamp = -1) {
    if (hover.island === island && hover.region === region && hover.cell === cell && hover.stamp === stamp) return
    hover = { island, region, cell, stamp }
    wake()
  }
  function button(island: number, region: number, click: () => void) {
    const b = document.createElement('button')
    b.type = 'button'
    b.hidden = true
    b.style.setProperty('--land', islands[island].hue)
    const enter = () => {
      setHover(island, region)
      hooks.hover(undefined, { x: 0, y: 0 })
    }
    b.onpointerenter = (e) => {
      enter()
      if (e.pointerType === 'mouse') sound.region(region < 0 ? island * 5 : region)
    }
    b.onfocus = enter
    b.onpointerleave = b.onblur = () => {
      if (!b.matches(':focus-visible, :hover')) setHover()
    }
    b.onclick = click
    labels.insertBefore(b, hint)
    return b
  }
  let continents: { b: HTMLButtonElement; refresh: () => void }[] = []
  let badges: HTMLButtonElement[] = []
  function namePlaces() {
    continents = islands.map(({ key }, id) => {
      const count = meta.regions.reduce((n, r) => n + (islandOf(r.id) === id ? r.count : 0), 0)
      const b = button(id, -1, () => visit(id))
      b.dataset.island = String(id)
      const name = document.createElement('span'),
        n = document.createElement('small')
      name.className = 'place-name'
      n.className = 'place-count'
      b.append(name, n)
      return {
        b,
        refresh() {
          name.textContent = t(key)
          n.textContent = formatInt(count)
          b.setAttribute('aria-label', t('explore.focusIsland', { name: name.textContent, n: n.textContent }))
        },
      }
    })
    badges = meta.regions.map((region) => {
      const b = button(islandOf(region.id), region.id, () => hooks.query(region.query))
      b.dataset.region = String(region.id)
      return b
    })
    refreshTitles()
  }
  const hint = document.createElement('span')
  hint.className = 'place-hint'
  hint.hidden = true
  hint.setAttribute('aria-hidden', 'true')
  const crumb = document.createElement('nav')
  crumb.className = 'place-crumb'
  crumb.hidden = true
  const [crumbHome, crumbIsland] = [flyHome, () => visit(here.island)].map((click) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.onclick = () => {
      canvas.focus({ preventScroll: true })
      click()
    }
    crumb.append(b)
    return b
  })
  const crumbRegion = document.createElement('b')
  crumb.append(crumbRegion)
  labels.append(hint, crumb)
  let here = { island: 0, region: -1 }
  let measured = false
  const sizes = new Map<HTMLElement, { rx: number; ry: number }>()

  function measure() {
    const compact = frame.right - frame.left < 620 || frame.bottom - frame.top < 340
    const list = [...continents.map(({ b }) => b), ...badges]
    for (const b of list) {
      b.classList.toggle('compact', compact)
      b.hidden = false
    }
    for (const b of list) sizes.set(b, { rx: b.offsetWidth / 2 + 4, ry: b.offsetHeight / 2 + 3 })
    measured = !list.length || list[0].offsetWidth > 0
  }
  function put(el: HTMLElement, { x, y }: XY, half = sizes.get(el)!) {
    // Whole pixels keep the type sharp.
    const at = `translate(${Math.round(x - origin.x - half.rx + 4)}px,${Math.round(y - origin.y - half.ry + 3)}px)`
    if (el.style.transform !== at) el.style.transform = at
    el.hidden = false
  }
  function layout() {
    if (!measured) measure()
    const depth = level()
    const open = !blocked()
    covers = []
    const reserved: Rect[] = []
    // The zoom buttons of the explore page. Phones have them above the map.
    if (!embedded && height > 520 && width >= 760) {
      const [right, bottom] = width <= 900 ? [12, 118] : [24, 65]
      reserved.push({ left: width - right - 50, top: height - bottom - 148, right: width, bottom: height })
    }
    const area = { left: frame.left + 4, top: frame.top + 2, right: frame.right - 4, bottom: frame.bottom - (embedded && depth ? 42 : 2) }
    const names = continents.map(({ b }, id): Box => ({ ...toScreen(turn(shores[id][Number(portrait)])), ...sizes.get(b)! }))
    const settled = open && !depth ? settle(names, area, reserved) : []
    continents.forEach(({ b }, id) => {
      if (settled[id]) put(b, settled[id])
      else b.hidden = true
      b.dataset.lit = String(hover.island === id)
    })
    covers.push(...settled)

    const near = meta.regions.filter((r) => {
      if (!open || depth !== 1) return false
      const { x, y } = toScreen(turn(r))
      return x > area.left && x < area.right && y > area.top && y < area.bottom
    })
    const spots = settle(
      near.map((r) => ({ ...toScreen(turn(r)), ...sizes.get(badges[r.id])! })),
      area,
      reserved,
    )
    const shown = new Set<number>()
    near.forEach((r, i) => {
      const a = spots[i]
      // A crowded screen drops a name rather than stacking two.
      if (covers.some((b) => Math.abs(a.x - b.x) < a.rx + b.rx - 4 && Math.abs(a.y - b.y) < a.ry + b.ry - 3)) return
      covers.push(a)
      shown.add(r.id)
      put(badges[r.id], a)
    })
    badges.forEach((b, id) => {
      if (!shown.has(id)) b.hidden = true
      b.dataset.lit = String(hover.region === id)
    })

    const pointed = meta.regions[hover.region]
    if (open && !depth && pointed) {
      const name = hooks.title(pointed)
      if (hint.textContent !== name) hint.textContent = name
      hint.hidden = false
      const half = { rx: hint.offsetWidth / 2 + 4, ry: hint.offsetHeight / 2 + 3 }
      const taken = settled.map((b): Rect => ({ left: b.x - b.rx, top: b.y - b.ry, right: b.x + b.rx, bottom: b.y + b.ry }))
      const [at] = settle([{ ...toScreen(turn(pointed)), ...half }], area, taken)
      put(hint, at, half)
    } else hint.hidden = true

    crumb.hidden = !open || !depth || !continents.length
    if (!crumb.hidden) {
      const region = hover.region >= 0 ? hover.region : regionAt(view)
      const island = region >= 0 ? islandOf(region) : here.island
      const next = { island, region: region >= 0 ? region : here.island === island ? here.region : -1 }
      if (next.island !== here.island || next.region !== here.region || !crumbIsland.textContent) {
        here = next
        crumbHome.textContent = t('hero.continentFull')
        crumbIsland.textContent = t(islands[island].key)
        crumbRegion.textContent = meta.regions[here.region] ? hooks.title(meta.regions[here.region]) : ''
        crumbRegion.hidden = !crumbRegion.textContent
        crumb.style.setProperty('--land', islands[island].hue)
      }
    }
  }
  function refreshTitles() {
    for (const c of continents) c.refresh()
    for (const r of meta.regions) {
      badges[r.id].textContent = hooks.title(r)
      badges[r.id].title = `${r.query} · ${formatInt(r.count)}`
    }
    crumb.setAttribute('aria-label', t('explore.crumb'))
    crumbIsland.textContent = hint.textContent = ''
    measured = false
    wake()
  }

  // ---- painting --------------------------------------------------------------------------
  const tiles = new Map<string, { image: ImageBitmap; born: number }>()
  const pending = new Set<string>()
  const failed = new Map<string, number>()
  /** District tiles on screen that already show their own sprites. */
  const ready = new Set<number>()
  /** The same for the tiles that hold every single sprite, by their place on screen. */
  const exact = new Set<string>()
  let busy = false

  function span(cells: number, visitTile: (x: number, y: number, box: [number, number, number, number]) => void) {
    const o = offset()
    const size = cells * view.z
    const x1 = Math.min(Math.ceil(cols / cells), Math.ceil((width - o.x) / size)),
      y1 = Math.min(Math.ceil(rows / cells), Math.ceil((height - o.y) / size))
    for (let y = Math.max(0, Math.floor(-o.y / size)); y < y1; y++)
      for (let x = Math.max(0, Math.floor(-o.x / size)); x < x1; x++) {
        const l = Math.round(o.x + x * size),
          top = Math.round(o.y + y * size)
        visitTile(x, y, [l, top, Math.round(o.x + (x + 1) * size) - l, Math.round(o.y + (y + 1) * size) - top])
      }
  }
  const tileKey = (layer: Layer, x: number, y: number) => (portrait ? `p${layer}/${y}_${x}` : `${layer}/${x}_${y}`)
  function occupied(x: number, y: number) {
    if (!grid.length) {
      // Until the cells are known, any land in the tile will do.
      for (let i = 0; i < 64; i++) if (regionAt({ x: x * 32 + (i % 8) * 4 + 2, y: y * 32 + (i >> 3) * 4 + 2 }) >= 0) return true
      return false
    }
    for (let r = 0; r < 32; r++) {
      const i = portrait ? indexAt(x * 32 + r, y * 32) : indexAt(x * 32, y * 32 + r)
      if (i >= 0 && grid.subarray(i, i + 32).some((v) => v >= 0)) return true
    }
    return false
  }
  function drawSprites(now: number) {
    ready.clear()
    exact.clear()
    const near = clamp((view.z / districtScale - 0.9) / 0.1, 0, 1)
    const show = 1 - veil
    if (!near || !show) return
    const jobs: { key: string; far: number }[] = []
    let visible = 0
    const find = (layer: Layer, x: number, y: number, [l, top, w, h]: [number, number, number, number]) => {
      visible++
      const key = tileKey(layer, x, y)
      const tile = tiles.get(key)
      if (tile) {
        tiles.delete(key)
        tiles.set(key, tile)
        const alpha = reducedMotion ? 1 : clamp((now - tile.born) / 160, 0, 1)
        if (alpha < 1) busy = true
        return { image: tile.image, alpha }
      }
      // On the way to one sprite, wait until its own surroundings are in view.
      const early = layer === 'tiles' && flight && now - flight.start < flight.path.duration * 0.6
      if (!early && !blocked() && !pending.has(key) && (failed.get(key) ?? 0) < Date.now() && (layer === 'districts' || occupied(x, y)))
        jobs.push({ key, far: Math.hypot(l + w / 2 - mid.x, top + h / 2 - mid.y) })
    }
    const full = level() === 3
    const districts = new Map<string, ImageBitmap>()
    ctx.imageSmoothingEnabled = view.z < 2
    span(512, (x, y, box) => {
      const tile = find('districts', x, y, box)
      if (!tile) return
      districts.set(`${x}_${y}`, tile.image)
      if (near * tile.alpha > 0.5) ready.add(portrait ? x * 64 + y : y * 64 + x)
      if (full) return
      ctx.globalAlpha = near * tile.alpha * show
      ctx.drawImage(tile.image, ...box)
    })
    if (full) {
      ctx.imageSmoothingEnabled = view.z < 16
      span(32, (x, y, box) => {
        const tile = find('tiles', x, y, box)
        const alpha = tile?.alpha ?? 0
        if (alpha > 0.5) exact.add(`${x}_${y}`)
        // The coarser sprites stay until the real cells replace them.
        const coarse = alpha < 1 && districts.get(`${x >> 4}_${y >> 4}`)
        if (coarse) {
          ctx.globalAlpha = (1 - alpha) * show
          ctx.drawImage(coarse, (x % 16) * 64, (y % 16) * 64, 64, 64, ...box)
        }
        if (tile) {
          ctx.globalAlpha = alpha * show
          ctx.drawImage(tile.image, ...box)
        }
      })
    }
    ctx.globalAlpha = 1
    jobs.sort((a, b) => a.far - b.far)
    for (const { key } of jobs.slice(0, Math.max(0, 6 - pending.size))) {
      pending.add(key)
      bitmap(`${key.replace(/^p/, '')}.webp`)
        .then((tile) => (key.startsWith('p') ? portraitTile(tile) : tile))
        .then((image) => {
          tiles.set(key, { image, born: performance.now() })
          while (tiles.size > Math.max(44, visible + 6)) {
            const first = tiles.keys().next().value!
            tiles.get(first)?.image.close()
            tiles.delete(first)
          }
        })
        .catch(() => {
          failed.set(key, Date.now() + 10000)
        })
        .finally(() => {
          pending.delete(key)
          wake()
        })
    }
  }

  function drawStamps(ms: number) {
    if (!stamps || veil === 1) return
    const { xs, ys } = stamps
    const { order, large, levels } = arrangement
    const o = offset()
    const across = portrait ? ys : xs,
      down = portrait ? xs : ys
    const z = view.z
    const reach = Math.hypot(cols, rows) / 2
    const step = reducedMotion ? 1 : ms / 170
    const deep = level() === 3
    ctx.imageSmoothingEnabled = false
    // The most prominent sprites are drawn last, on top.
    for (let k = order.length - 1; k >= 0; k--) {
      const i = order[k]
      const x = Math.round(o.x + across[i] * z),
        y = Math.round(o.y + down[i] * z)
      const half = k < large ? STAMP : STAMP / 2
      const off = x < -half || y < -half || x > width + half || y > height + half
      let target = levels[k] <= z && !deep ? 1 : 0
      if (target && covers.some((b) => Math.abs(b.x - x) < b.rx + half - 3 && Math.abs(b.y - y) < b.ry + half - 3)) target = 0
      if (target && ready.has((ys[i] >> 9) * 64 + (xs[i] >> 9))) target = 0
      if (target && reveal < REVEAL && Math.hypot(across[i] - view.x, down[i] - view.y) / reach > reveal / REVEAL) target = 0
      if (off) {
        presence[i] = target
        continue
      }
      if (presence[i] !== target) {
        presence[i] = target ? Math.min(1, presence[i] + step) : Math.max(0, presence[i] - step)
        if (presence[i] !== target) busy = true
      }
      if (!presence[i]) continue
      ctx.globalAlpha = presence[i] * (1 - 0.62 * (dim[stamps.region[i]] ?? 0)) * (1 - veil)
      const [sx, sy] = stamps.source(i)
      ctx.drawImage(stamps.image, sx, sy, STAMP, STAMP, x - half, y - half, half * 2, half * 2)
    }
    ctx.globalAlpha = 1
    if (reveal < REVEAL) {
      reveal += ms
      busy = true
    }
  }

  /** The scattered sprite whose painted pixels are at a point of the canvas, topmost first. */
  function stampAt(p: XY) {
    if (!stamps) return -1
    const { xs, ys, covers: paints } = stamps
    const { order, large } = arrangement
    const o = offset()
    const k = order.findIndex((i, rank) => {
      if (presence[i] < 0.5) return false
      const { x, y } = turn({ x: xs[i], y: ys[i] })
      const half = rank < large ? STAMP : STAMP / 2
      const left = Math.round(o.x + x * view.z) - half,
        top = Math.round(o.y + y * view.z) - half
      return paints(i, (p.x - left) / (half * 2), (p.y - top) / (half * 2))
    })
    return k < 0 ? -1 : order[k]
  }
  /** Lift the sprite under the pointer off the map with a light outline. */
  function drawLifted(i: number) {
    if (!stamps || presence[i] < 0.5) return
    const at = toScreen(turn({ x: stamps.xs[i], y: stamps.ys[i] }))
    const x = Math.round(at.x),
      y = Math.round(at.y)
    const half = arrangement.order.indexOf(i) < arrangement.large ? STAMP : STAMP / 2
    const [sx, sy] = stamps.source(i)
    ctx.imageSmoothingEnabled = false
    for (const [dx, dy] of [
      [-2, 0],
      [2, 0],
      [0, -2],
      [0, 2],
    ])
      ctx.drawImage(stamps.glow, sx, sy, STAMP, STAMP, x - half + dx, y - half + dy, half * 2, half * 2)
    ctx.drawImage(stamps.image, sx, sy, STAMP, STAMP, x - half, y - half, half * 2, half * 2)
  }

  function ease(ms: number) {
    const covered = Number(blocked())
    if (veil !== covered) {
      const step = reducedMotion ? 1 : ms / 200
      veil = clamp(covered, veil - step, veil + step)
      if (veil !== covered) busy = true
    }
    const k = approach(ms, 80)
    const depth = level()
    for (const { id } of meta.regions) {
      const island = islandOf(id)
      let shade = 0
      if (hits && !blocked()) shade = hits.has(id) ? 0.12 : 0.55
      if (depth < 3 && hover.island >= 0) {
        if (hover.region === id || (hover.region < 0 && hover.island === island)) shade = 0
        else if (hover.island === island) shade = Math.max(shade, 0.2)
        else shade = Math.max(shade, 0.45)
      }
      for (const [list, target] of [
        [lit, Number(hover.region === id)],
        [dim, shade],
      ] as const) {
        list[id] += (target - list[id]) * k
        if (Math.abs(target - list[id]) < 0.01) list[id] = target
        else busy = true
      }
    }
  }

  function bracket(x: number, y: number, size: number, color: string, line: number) {
    const arm = Math.max(6, Math.round(size * 0.26))
    const half = Math.round(size / 2)
    ctx.fillStyle = color
    for (const sx of [-1, 1])
      for (const sy of [-1, 1]) {
        const cx = x + sx * half,
          cy = y + sy * half
        ctx.fillRect(sx < 0 ? cx : cx - arm, sy < 0 ? cy : cy - line, arm, line)
        ctx.fillRect(sx < 0 ? cx : cx - line, sy < 0 ? cy : cy - arm, line, arm)
      }
  }

  function drawMarks(now: number) {
    if (blocked()) return
    const depth = level()
    const o = offset()
    markers.forEach((cell, i) => {
      const { x, y } = cellPoint(cell)
      if (x < -40 || y < -40 || x > width + 40 || y > height + 40) return
      const age = reducedMotion ? Infinity : now - marked - Math.min(420, i * 22)
      if (age < 520) busy = true
      if (age < 0) return
      if (age < 520) {
        const u = age / 520
        const ring = Math.round(5 + 17 * (1 - (1 - u) ** 3))
        ctx.globalAlpha = 1 - u
        ctx.strokeStyle = GOLD
        ctx.lineWidth = 2
        ctx.strokeRect(x - ring, y - ring, ring * 2, ring * 2)
        ctx.globalAlpha = 1
      }
      if (depth === 3) {
        ctx.strokeStyle = GOLD
        ctx.lineWidth = 2
        ctx.strokeRect(x - view.z / 2, y - view.z / 2, view.z, view.z)
        return
      }
      const r = age < 90 ? 5 : 3
      ctx.fillStyle = NIGHT
      ctx.fillRect(x - r - 2, y - r, r * 2 + 4, r * 2)
      ctx.fillRect(x - r, y - r - 2, r * 2, r * 2 + 4)
      ctx.fillStyle = GOLD
      ctx.fillRect(x - r, y - r, r * 2, r * 2)
      ctx.fillStyle = CREAM
      ctx.fillRect(x - 1, y - 1, 2, 2)
    })
    if (hover.stamp >= 0) drawLifted(hover.stamp)
    else if (hover.cell >= 0 && depth && !markers.includes(hover.cell)) {
      const p = project(reverse[hover.cell])
      const size = depth === 3 && !coarseAt(p) ? 1 : 8
      const l = Math.round(o.x + Math.floor(p.x / size) * size * view.z),
        top = Math.round(o.y + Math.floor(p.y / size) * size * view.z),
        side = Math.round(size * view.z)
      ctx.lineWidth = 4
      ctx.strokeStyle = NIGHT
      ctx.strokeRect(l, top, side, side)
      ctx.lineWidth = 2
      ctx.strokeStyle = CREAM
      ctx.strokeRect(l, top, side, side)
    }
    if (chosen >= 0 && reverse[chosen] >= 0) {
      const { x, y } = cellPoint(chosen)
      const beat = reducedMotion || Math.floor(now / TIDE) % 2 ? 0 : 4
      const size = Math.max(28, view.z + 12) + beat
      bracket(x, y, size + 4, NIGHT, 7)
      bracket(x, y, size, GOLD, 3)
    }
  }

  /** Paint one frame. Returns whether something is still easing. */
  function draw(now: number, ms: number) {
    busy = false
    const z = view.z
    const o = offset()
    const mapSpace = () => (portrait ? ctx.setTransform(0, z, z, 0, o.x, o.y) : ctx.setTransform(z, 0, 0, z, o.x, o.y))
    canvas.classList.toggle('near', z > home * 1.15)
    ease(ms)
    layout()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    ctx.clearRect(0, 0, width, height)
    // The painted ground steps back as the sprites themselves take over.
    const deep = clamp(Math.log(z / (districtScale * 0.8)) / Math.log(fullScale / (districtScale * 0.8)), 0, 1)
    const solid = 1 - 0.62 * deep
    const paintGround = ({ coast, land }: Ground, alpha: number) => {
      ctx.imageSmoothingEnabled = false
      ctx.globalAlpha = alpha
      ctx.drawImage(coast.water, ...coast.area)
      ctx.globalAlpha = alpha * (1 - veil)
      ctx.drawImage(coast.waves[reducedMotion ? 0 : Math.floor(now / TIDE) % FOAM_FRAMES], ...coast.area)
      // The preview has a single small copy, which only looks like a painting when it is smoothed.
      ctx.imageSmoothingEnabled = z < 1 || land.length === 1
      ctx.globalAlpha = alpha * solid
      ctx.drawImage(land[Math.min(z < 0.3 ? 2 : z < 0.6 ? 1 : 0, land.length - 1)], 0, 0, meta.width, meta.height)
      ctx.imageSmoothingEnabled = false
      ctx.globalAlpha = alpha * (1 - deep)
      ctx.drawImage(coast.rim, ...coast.area)
    }
    mapSpace()
    if (ground) {
      if (former) {
        paintGround(former, 1)
        developed = reducedMotion ? 1 : Math.min(1, developed + ms / DEVELOP)
        busy = true
      }
      paintGround(ground, developed)
      if (developed === 1) former = undefined
    } else if (picture) {
      ctx.imageSmoothingEnabled = z < 1
      ctx.globalAlpha = solid
      ctx.drawImage(picture, 0, 0, meta.width, meta.height)
    }
    const chart = terrain
    if (chart) {
      const { frontier, masks } = chart
      ctx.imageSmoothingEnabled = false
      ctx.globalAlpha = (level() ? 0.8 : 0.4) * (1 - 0.7 * deep) * (1 - veil)
      ctx.drawImage(frontier.image, ...frontier.area)
      masks.forEach((mask, id) => {
        if (!mask || !dim[id]) return
        ctx.globalAlpha = dim[id]
        ctx.drawImage(mask.image, ...mask.area)
      })
      ctx.fillStyle = CREAM
      lit.forEach((on, id) => {
        if (!on) return
        ctx.globalAlpha = on * (level() < 2 ? 0.2 : 0.07)
        ctx.fill(chart.regionPath(id))
      })
    }
    ctx.globalAlpha = 1
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    // The canvas now shows the same land in the same place, so the page's own copy can go.
    if (preview && picture && width && preview.dataset.done === undefined) preview.dataset.done = ''
    drawSprites(now)
    drawStamps(ms)
    if (chart && !blocked()) {
      const outline = (path: Path2D, color: string, line: number, alpha: number) => {
        ctx.globalAlpha = alpha
        ctx.lineJoin = 'round'
        ctx.strokeStyle = NIGHT
        ctx.lineWidth = (line + 3) / z
        ctx.stroke(path)
        ctx.strokeStyle = color
        ctx.lineWidth = line / z
        ctx.stroke(path)
      }
      mapSpace()
      if (level() === 0 && hover.island >= 0) outline(chart.islandPath(hover.island), islands[hover.island].hue, 2, 0.95)
      lit.forEach((on, id) => {
        if (on) outline(chart.regionPath(id), level() < 2 ? CREAM : GOLD, 2, on)
      })
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.globalAlpha = 1
    }
    drawMarks(now)
    return busy
  }

  // ---- input -----------------------------------------------------------------------------
  const districtAt = (at: XY) => {
    const { x, y } = turn(at)
    return ready.has((y >> 9) * 64 + (x >> 9))
  }
  /** Close up, a tile that is still loading shows the district's sprites in its place. */
  const coarseAt = (at: XY) => districtAt(at) && !exact.has(`${at.x >> 5}_${at.y >> 5}`)
  /**
   * What is drawn at a point of the canvas: a search marker, a sprite, or else the land alone.
   * Keys act on the land at the centre, so they pass over the scattered sprites.
   */
  function pick(p: XY, scattered = true) {
    const reach = Math.max(8, view.z / 2)
    let nearest = -1,
      best = reach
    if (level() < 3)
      for (const cell of markers) {
        const at = cellPoint(cell)
        const far = Math.max(Math.abs(at.x - p.x), Math.abs(at.y - p.y))
        if (far <= best) {
          nearest = cell
          best = far
        }
      }
    if (nearest >= 0) return { cell: nearest, region: regions[reverse[nearest]], stamp: -1 }
    const at = toMap(p)
    // Each district sprite stands for the middle of its own block of 8 by 8 cells.
    const middle = (v: number) => Math.floor(v / 8) * 8 + 4
    let index = indexAt(at.x, at.y)
    // A sprite just located counts as itself even before its tile arrives.
    const single = level() === 3 && (!coarseAt(at) || (chosen >= 0 && grid[index] === chosen))
    if (!single) {
      if (!districtAt(at)) {
        const stamp = scattered ? stampAt(p) : -1
        return stamp < 0 || !stamps ? { cell: -1, region: regionAt(at), stamp } : { cell: stamps.cells[stamp], region: stamps.region[stamp], stamp }
      }
      index = indexAt(middle(at.x), middle(at.y))
    }
    const cell = grid[index] ?? -1
    return { cell, region: cell >= 0 ? regions[index] : regionAt(at), stamp: -1 }
  }
  let mouse: { x: number; y: number; clientX: number; clientY: number } | undefined
  function local(e: { clientX: number; clientY: number }) {
    const rect = canvas.getBoundingClientRect()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }
  function point(at: NonNullable<typeof mouse>) {
    if (blocked() || flight || goal) return
    const { cell, region, stamp } = pick(at)
    if (region >= 0 && region !== hover.region) sound.region(region)
    else if (cell >= 0 && cell !== hover.cell) sound.tick(2600, 0.006)
    setHover(islandOf(region), region, cell, stamp)
    canvas.style.cursor = cell >= 0 ? 'pointer' : region >= 0 && level() < 2 ? 'zoom-in' : 'grab'
    hooks.hover(cell >= 0 ? cell : undefined, { x: at.clientX, y: at.clientY })
  }
  function activate(p: XY, scattered = true) {
    const { cell, region } = pick(p, scattered)
    if (cell >= 0) hooks.inspect(cell)
    else if (region >= 0 && level() === 0) visit(islandOf(region))
    else if (region >= 0 && level() === 1) dive(region, toMap(p))
    else zoom(1.8, p)
  }

  const pointers = new Map<number, XY>()
  let drag = 0
  let grip = { x: 0, y: 0, size: 0 }
  let stirred = 0
  function pinch() {
    const [a, b] = [...pointers.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, size: Math.hypot(a.x - b.x, a.y - b.y) }
  }
  canvas.onpointerdown = (e) => {
    if (blocked() || e.button !== 0) return
    halt()
    canvas.setPointerCapture(e.pointerId)
    const p = local(e)
    pointers.set(e.pointerId, p)
    drag = pointers.size === 1 ? 0 : 10
    if (pointers.size === 2) grip = pinch()
    stirred = e.timeStamp
    hooks.hover(undefined, p)
    // A finger has no hover, so the press itself shows what it is on.
    if (pointers.size === 1 && e.pointerType !== 'mouse') {
      const { cell, region, stamp } = pick(p)
      setHover(islandOf(region), region, cell, stamp)
    }
    wake()
  }
  canvas.onpointermove = (e) => {
    const p = local(e)
    const prev = pointers.get(e.pointerId)
    if (e.pointerType === 'mouse') mouse = { ...p, clientX: e.clientX, clientY: e.clientY }
    if (!prev) {
      if (mouse && e.pointerType === 'mouse') point(mouse)
      return
    }
    pointers.set(e.pointerId, p)
    if (pointers.size === 2) {
      const next = pinch()
      const at = toMap(grip)
      const z = clamp(view.z * (grip.size > 0 ? next.size / grip.size : 1), home, MAX_SCALE)
      view = bound({ x: at.x - (next.x - mid.x) / z, y: at.y - (next.y - mid.y) / z, z })
      grip = next
    } else if (pointers.size === 1) {
      const dx = p.x - prev.x,
        dy = p.y - prev.y
      drag += Math.hypot(dx, dy)
      const ms = Math.max(4, e.timeStamp - stirred)
      stirred = e.timeStamp
      if (drag <= 5) return
      setHover()
      drift = { x: clamp((drift.x + dx / ms) / 2, -3, 3), y: clamp((drift.y + dy / ms) / 2, -3, 3) }
      view = bound({ x: view.x - dx / view.z, y: view.y - dy / view.z, z: view.z })
    }
    wake()
  }
  function release(e: PointerEvent) {
    if (!pointers.delete(e.pointerId)) return false
    if (reducedMotion || pointers.size || e.timeStamp - stirred > 70) drift = { x: 0, y: 0 }
    if (e.pointerType !== 'mouse') setHover()
    wake()
    return true
  }
  canvas.onpointerup = (e) => {
    const tap = release(e) ? drag <= 5 && !pointers.size : blocked()
    if (!tap) return
    // ownTouches() also cancels the focus that follows a tap. Take it here, which closes a phone's keyboard.
    if (e.pointerType === 'touch') canvas.focus({ preventScroll: true })
    if (!blocked()) activate(local(e))
  }
  ownTouches(canvas)
  canvas.onpointercancel = release
  canvas.onpointerleave = (e) => {
    mouse = undefined
    if (pointers.size) return
    setHover()
    hooks.hover(undefined, e)
  }
  const wheel = (e: WheelEvent) => {
    e.preventDefault()
    if (blocked()) return
    hooks.hover(undefined, e)
    zoom(Math.exp(-clamp(e.deltaY * (e.deltaMode === 1 ? 16 : 1), -250, 250) * 0.0035), local(e))
  }
  canvas.onwheel = wheel
  labels.addEventListener('wheel', wheel, { passive: false })
  const controls = (dir: number) => {
    if (dir) return zoom(dir > 0 ? 1.85 : 1 / 1.85)
    chosen = -1
    flyHome()
  }
  canvas.onkeydown = (e) => {
    if (blocked() || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
    const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')
    const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')
    if (dx || dy) {
      flight = goal = undefined
      setHover()
      if (reducedMotion) view = bound({ x: view.x + (dx * 80) / view.z, y: view.y + (dy * 80) / view.z, z: view.z })
      // The glide of advance() adds up to 80 pixels for each press.
      else drift = { x: clamp(drift.x - (dx * 80) / 150, -3, 3), y: clamp(drift.y - (dy * 80) / 150, -3, 3) }
      wake()
    } else if (e.key === '+' || e.key === '=') controls(1)
    else if (e.key === '-') controls(-1)
    else if (e.key === '0' && !embedded) controls(0)
    else if (e.key === 'Enter') activate(mid, false)
    else return
    hooks.hover(undefined, { x: 0, y: 0 })
    e.preventDefault()
  }

  function highlight(cells: number[]) {
    if (!grid.length) {
      asked = cells
      wake()
      return
    }
    const next = cells.filter((cell) => reverse[cell] >= 0)
    if (next.length === markers.length && next.every((cell, i) => cell === markers[i])) return
    markers = next
    marked = performance.now()
    hits = markers.length ? new Set(markers.map((cell) => regions[reverse[cell]])) : undefined
    setHover()
    wake()
  }
  function locate(cell: number) {
    if (!grid.length) {
      halt()
      chosen = wanted = cell
      // The cells come last. Fetch them now, and fly unless the visitor has moved on by then.
      void findCells().catch(ignore)
      return
    }
    const index = reverse[cell]
    if (!(index >= 0)) return
    chosen = cell
    fly({ ...project(index), z: LOCATE_SCALE })
  }

  // ---- arrival ---------------------------------------------------------------------------
  const files = {
    places: once(() => Promise.all([get('meta.json').then((r): Promise<Meta> => r.json()), loadMeta(), compressedAsset('semantic/map/regions.bin')])),
    painting: once(() => bitmap('overview.png')),
    sprites: once(() => Promise.all([bitmap('samples.webp'), get('samples.json').then((r): Promise<Sample[]> => r.json())])),
    grid: once(() => compressedAsset('semantic/map/grid.bin')),
  }
  const mismatch = () => new Error('Map and atlas do not match')

  /** Set the land from a picture, and the regions on it once they are known. */
  function setPicture(image: ImageBitmap) {
    picture = image
    const next = bake(() => createGround(image, meta))
    if (ground && next) {
      former = ground
      developed = 0
    }
    ground = next
    setRegions()
  }
  function setRegions() {
    const land = picture
    if (!land || !regions.length) return
    terrain = bake(() => createTerrain(land, regions, meta))
    survey()
    wake()
  }

  const sketch = once(async () => {
    const image = preview?.querySelector('img')
    if (!image) return
    await image.decode()
    const small = await createImageBitmap(image)
    // The painting itself may have been in the browser's cache.
    if (!picture) setPicture(small)
    wake()
  })
  const chart = once(async () => {
    const [map, atlas, buffer] = await files.places()
    if (buffer.byteLength !== map.width * map.height || atlas.count !== map.count) throw mismatch()
    // The painting is often only a moment behind. Without it, the regions fit its preview as well.
    await sketch().catch(ignore)
    await Promise.race([files.painting().catch(ignore), new Promise((resolve) => setTimeout(resolve, GRACE))])
    if (!picture) await files.painting()
    side = atlas.side
    lit = new Float32Array(map.regions.length)
    dim = new Float32Array(map.regions.length)
    const resized = map.width !== meta.width || map.height !== meta.height
    meta = map
    regions = new Uint8Array(buffer)
    if (resized && picture) setPicture(picture)
    else setRegions()
    if (resized) {
      cols = portrait ? meta.height : meta.width
      rows = portrait ? meta.width : meta.height
      view = { x: cols / 2, y: rows / 2, z: home }
      resize()
    }
    namePlaces()
    hooks.progress('places')
  })
  const paint = once(async () => {
    const image = await files.painting()
    setPicture(image)
    wake()
    await chart()
    if (image.width !== meta.width || image.height !== meta.height) throw mismatch()
  })
  function setStamps([sheet, samples]: [ImageBitmap, Sample[]]) {
    stamps = createStamps(sheet, samples, grid, regions, meta.width, terrain?.shoreAt ?? (() => Infinity))
    presence = new Float32Array(stamps.count)
    setHover()
    arrange()
    wake()
  }
  const scatter = once(async () => {
    const sprites = await files.sprites()
    await chart()
    setStamps(sprites)
  })
  const findCells = once(async () => {
    const buffer = await files.grid()
    await chart()
    const cells = new Int32Array(buffer)
    if (cells.length !== meta.width * meta.height) throw mismatch()
    reverse = new Int32Array(side ** 2).fill(-1)
    cells.forEach((cell, i) => {
      if (cell >= 0) reverse[cell] = i
    })
    grid = cells
    const mark = asked,
      next = wanted
    asked = []
    highlight(mark)
    if (next >= 0) locate(next)
    wake()
  })

  let loading: Promise<void> | undefined
  let incomplete = false
  /** Fetch what is missing, the first screen first. Can be called again after a failure. */
  function load() {
    loading ??= (async () => {
      incomplete = false
      try {
        await Promise.all([sketch().catch(ignore), chart(), paint(), scatter()])
        await findCells()
        // A stale sheet must not put a sprite where the map holds a different one.
        const sprites = await files.sprites()
        if (sprites[1].some(([at, cell]) => cell >= 0 && grid[at] !== cell)) setStamps(sprites)
        if (canvas.dataset.terrain) return
        canvas.dataset.terrain = terrain ? 'continent' : 'fallback'
        traceOutlines()
        hooks.progress('ready')
      } catch (err) {
        console.warn(err)
        incomplete = true
        hooks.progress('error')
      } finally {
        loading = undefined
      }
    })()
    return loading
  }
  window.addEventListener('online', () => {
    if (incomplete) void load()
  })
  /** Trace the outlines one by one while the visitor looks at the map. */
  function traceOutlines() {
    const land = terrain
    if (!land) return
    const paths = [...islands.map((_, id) => () => land.islandPath(id)), ...meta.regions.map((r) => () => land.regionPath(r.id))]
    const next = () => {
      paths.shift()?.()
      if (paths.length) setTimeout(next, 60)
    }
    setTimeout(next, 900)
  }

  window.addEventListener('resize', resize)
  // Names are measured, so a late font moves them.
  document.fonts.addEventListener('loadingdone', () => {
    measured = false
    wake()
  })
  crumb.setAttribute('aria-label', t('explore.crumb'))
  resize()

  return {
    get meta() {
      return meta
    },
    load,
    refit,
    regionOf,
    cellPoint,
    controls,
    setActive(active: boolean) {
      if (!embedded || paused === !active) return
      if (active) {
        paused = false
        resize()
        return
      }
      halt()
      setHover()
      pointers.clear()
      mouse = undefined
      paused = true
      moving = false
      cancelAnimationFrame(request)
      clearTimeout(rest)
      request = 0
      sound.set('wind', 0)
    },
    refreshTitles,
    camera() {
      const { x, y } = turn(flight?.to ?? view)
      return [x, y, (flight?.to ?? view).z / home]
    },
    restore([x, y, ratio]: number[]) {
      halt()
      view = bound({ ...turn({ x, y }), z: home * ratio })
      wake()
    },
    mark: highlight,
    clearSelection() {
      chosen = wanted = -1
      wake()
    },
    locate,
    highlight,
  }
}
