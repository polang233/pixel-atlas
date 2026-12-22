import { cellInfo, displayCaption } from '../atlas'
import { getLocale, t } from '../i18n'
import type { SearchHit } from '../semantic/engine/search'
import type { createSearch, Method } from '../semantic/search'
import type { createWorld, Region } from '../semantic/world'

type View = 'planet' | 'continent'
type MapView = ReturnType<typeof createWorld>
type Search = ReturnType<typeof createSearch>

function readSession(key: string) {
  try {
    return sessionStorage.getItem('pixel-atlas.hero.' + key)
  } catch {
    return null
  }
}
export function saveSession(key: string, value: string) {
  try {
    sessionStorage.setItem('pixel-atlas.hero.' + key, value)
  } catch {
    // Links and in-memory cameras still work without storage.
  }
}
export function cameraOf(view: View, length: number) {
  try {
    const state = JSON.parse(readSession(view) ?? 'null')
    if (Array.isArray(state) && state.length === length && state.every(Number.isFinite) && state[2] > 0) return state as number[]
  } catch {
    // Ignore stale data.
  }
}

export function initialView(side: number) {
  const params = new URLSearchParams(location.search)
  const raw = params.get('cell') ?? ''
  const cell = /^\d+$/.test(raw) && Number(raw) < side ** 2 ? Number(raw) : -1
  const v = params.get('v')
  const continent = !params.has('bare') && (v === 'continent' || (v !== 'planet' && !params.has('cell') && readSession('view') === 'continent'))
  return { cell, continent, query: params.get('q')?.trim() ?? '' }
}

export function createLandscape(el: HTMLElement, inspect: (cell: number) => void, query: (term: string) => void) {
  const host = el.querySelector<HTMLElement>('.hero-world')!
  const canvas = host.querySelector('canvas')!
  const labels = host.querySelector<HTMLElement>('.hero-regions')!
  const notice = el.querySelector<HTMLElement>('.hero-notice')!
  const retry = notice.querySelector('button')!
  const tip = el.querySelector<HTMLElement>('.hero-tip')!
  const title = (region: Region) => (getLocale() === 'en' ? region.en : region.zh)
  let map: MapView | undefined
  let loading = false
  /** The regions have their names. Cells and sprites may still be on their way. */
  let placed = false
  let enabled = false
  let failed = false
  let flat = false
  let planetFailed = false
  let planetReady = false
  let fallback = false
  let pendingCell = -1
  let restoreCamera = true
  let pendingRegion: (() => void) | undefined
  let markers: number[] = []
  let hoverCell = -1
  let timer = 0
  let engine: Search | undefined
  let seq = 0
  let locked = false

  function banner() {
    const message = host.hidden
      ? planetFailed
        ? t('hero.atlasError')
        : !planetReady
          ? t('hero.planetLoading')
          : flat
            ? t('hero.flat')
            : ''
      : failed
        ? t('hero.continentError')
        : loading
          ? t(placed ? 'hero.continentDetail' : 'hero.continentLoading')
          : fallback
            ? t('hero.fallback')
            : ''
    notice.hidden = !message
    notice.querySelector('span')!.textContent = message
    retry.hidden = host.hidden || !failed
  }

  function hover(cell?: number, point?: { x: number; y: number }) {
    if (cell !== undefined && point) {
      tip.style.transform = `translate(${Math.max(6, Math.min(point.x + 14, el.clientWidth - 300))}px,${Math.max(6, Math.min(point.y + 16, el.clientHeight - 120))}px)`
    }
    if (hoverCell === (cell ?? -1)) return
    hoverCell = cell ?? -1
    clearTimeout(timer)
    tip.hidden = true
    if (cell === undefined) return
    timer = window.setTimeout(async () => {
      const info = await cellInfo(cell).catch(() => null)
      if (!enabled || hoverCell !== cell || !info) return
      const region = map?.regionOf(cell)
      tip.textContent = (region ? title(region) + ' · ' : '') + displayCaption(info)
      tip.hidden = false
    }, 110)
  }

  function resume() {
    if (!enabled || !map) return
    map.setActive(true)
    if (restoreCamera) {
      restoreCamera = false
      const camera = cameraOf('continent', 3)
      if (camera) map.restore(camera)
    }
    map.mark(markers)
    searchRegion()
    if (pendingCell >= 0) {
      map.locate(pendingCell)
      pendingCell = -1
    }
  }
  function searchRegion() {
    if (!enabled || !placed) return
    pendingRegion?.()
    pendingRegion = undefined
  }

  function progress(stage: 'places' | 'ready' | 'error') {
    if (stage === 'places') {
      placed = true
      searchRegion()
    } else {
      loading = false
      failed = stage === 'error'
    }
    banner()
  }

  /** Open the map on the land it has, and fetch the rest. Also the way to try again. */
  async function load() {
    if (loading) return
    loading = true
    failed = false
    banner()
    try {
      if (!map) {
        const { createWorld } = await import('../semantic/world')
        const preview = host.querySelector<HTMLElement>('.land-preview')
        map = createWorld(canvas, labels, preview, { inspect, query, title, hover, progress }, { embedded: true })
        resume()
      }
      void map.load()
    } catch {
      progress('error')
    }
  }
  retry.onclick = load

  function save() {
    if (map && enabled) saveSession('continent', JSON.stringify(map.camera()))
  }
  function lock() {
    locked = true
  }
  host.addEventListener('pointerdown', lock)
  host.addEventListener('wheel', lock, { passive: true })
  host.addEventListener('keydown', lock)

  function reset() {
    ++seq
    pendingRegion = undefined
    engine?.reset()
    markers = []
    map?.mark(markers)
    fallback = false
    banner()
  }

  async function openEngine() {
    const { createSearch } = await import('../semantic/search')
    engine ??= createSearch(() => {
      fallback = true
      banner()
    })
    return engine
  }

  /** First hits for the colour planet, whose own index is a much larger download. */
  async function glimpse(text: string, receive: (hits: SearchHit[]) => void) {
    const id = ++seq
    const engine = await openEngine().catch(() => undefined)
    if (!engine || id !== seq) return
    engine.run(
      { query: text, style: '', explore: false },
      (hits) => {
        if (id === seq) receive(hits)
      },
      // The planet's own index has the last word, so show nothing here that it would not search.
      { quick: true, literal: true },
    )
  }

  async function search(text: string, receive: (hits: SearchHit[], method: Method, correction?: string) => void, literal = false) {
    const id = ++seq
    locked = false
    let delivered = false
    try {
      const engine = await openEngine()
      if (id !== seq) return
      const regionForText = () => map?.meta.regions.find((r) => r.zh === text || r.en.toLowerCase() === text.toLowerCase())
      const region = regionForText()
      // A shared region name can arrive before the terrain. Keep ordinary searches independent of map loading.
      if (!placed)
        pendingRegion = () => {
          if (id === seq && !locked && regionForText()) void search(text, receive, literal)
        }
      engine.run(
        { query: region?.query ?? text, style: '', explore: false },
        (hits, method, correction) => {
          if (id !== seq || (delivered && locked)) return
          // A corrected spelling may still turn out to be the name of a region.
          if (method === 'exact' && !correction) pendingRegion = undefined
          delivered = true
          markers = hits.map((hit) => hit.cell)
          map?.mark(markers)
          if (method === 'fallback') {
            fallback = true
            banner()
          }
          receive(hits, method, correction)
        },
        { literal: literal || !!region },
      )
    } catch {
      if (id === seq) receive([], 'error')
    }
  }

  return {
    save,
    search,
    glimpse,
    /** Fetch the search code before the first query needs it. */
    prepare() {
      void openEngine().catch(() => {})
    },
    reset,
    /** The panel has given up some room, or taken it back. */
    refit() {
      if (enabled) map?.refit()
    },
    lock,
    setActive(active: boolean, continent: boolean) {
      enabled = active && continent
      host.hidden = !continent
      if (!enabled) {
        hover()
        map?.setActive(false)
      } else if (map) resume()
      else void load()
      banner()
    },
    setFlat() {
      flat = true
      banner()
    },
    overviewLoaded(success: boolean) {
      planetFailed = !success
      planetReady = success
      banner()
    },
    refresh() {
      hover()
      map?.refreshTitles()
      banner()
    },
    locate(cell: number) {
      lock()
      hover()
      if (map && enabled) map.locate(cell)
      else pendingCell = cell
    },
    deselect() {
      pendingCell = -1
      map?.clearSelection()
    },
    zoom(dir: number) {
      lock()
      hover()
      map?.controls(dir)
    },
  }
}
