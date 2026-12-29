import './styles/index.css'
import gsap from 'gsap'
import { cellInfo, loadMeta, spriteCanvas } from './atlas'
import { sound } from './audio'
import { createCart } from './chapters/cart'
import { createCthulhu } from './chapters/cthulhu'
import { createDungeon } from './chapters/dungeon'
import { createHero } from './chapters/hero'
import { createNeon } from './chapters/neon'
import { createOcean } from './chapters/ocean'
import { createOutro } from './chapters/outro'
import { createToolbox } from './chapters/toolbox'
import { createWorkshop } from './chapters/workshop'
import { createWorkshopLayers, type Layer } from './chapters/workshop-layers'
import { createExtensionGuide } from './extension'
import { initRepoStars } from './gh-stars'
import { initLocale, type MessageKey, onLocaleChange, t } from './i18n'
import { initLanguageSwitch } from './i18n/switch'
import { loadStrip, type Sprite } from './sprites'
import { runTransition } from './transitions'
import type { Chapter } from './types'
import { reducedMotion } from './types'

initLocale()
initLanguageSwitch()
initRepoStars(document.querySelector<HTMLAnchorElement>('.gh-link')!, 'polang233/pixel-atlas')

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!
const section = (id: string) => $<HTMLElement>(`.chapter[data-id="${id}"]`)

type Area = 'hero' | 'worlds' | 'workshop' | 'outro'

if (new URLSearchParams(location.search).has('bare')) document.documentElement.classList.add('bare')

// Measure the actual gap to the centered nav. The lazy GitHub count is
// intentionally excluded, so loading it never shifts the other controls.
function watchToolNames() {
  const bar = $('.topbar-tools')
  const nav = $('.topnav')
  const links = [...bar.querySelectorAll<HTMLElement>('.tool-link')]
  const other = [...bar.querySelectorAll<HTMLElement>('.lang-switch, .snd-btn')]
  const range = document.createRange()
  function measure() {
    if (!matchMedia('(min-width: 1280px)').matches) {
      bar.classList.remove('names-fit')
      return
    }
    const available = bar.getBoundingClientRect().right - nav.getBoundingClientRect().right
    let width = Number.parseFloat(getComputedStyle(bar).columnGap) * (bar.childElementCount - 1)
    for (const control of other) width += control.offsetWidth
    for (const link of links) {
      range.selectNodeContents(link.querySelector('.tool-name')!.firstChild!)
      width += Number.parseFloat(getComputedStyle(link).minWidth) + 6 + Math.ceil(range.getBoundingClientRect().width)
    }
    bar.classList.toggle('names-fit', width + 12 <= available)
  }
  const resize = new ResizeObserver(measure)
  for (const el of [$('.topbar'), nav, ...other]) resize.observe(el)
  document.fonts.ready.then(measure)
  measure()
}
watchToolNames()

async function boot() {
  // Share the metadata request with the hero while the chapter sprites decode.
  void loadMeta().catch(() => {})
  const names = ['depth', 'crt', 'workshop', 'dungeon', 'ocean', 'neon', 'cthulhu'] as const
  // The boot screen covers the page until all of this is in place, so the hook cannot run too early.
  const opening = createHero(section('hero'), {
    toWorkshop(sprite, info) {
      workshop.load(sprite, info.caption)
      openWorkshop('bench')
    },
  })
  opening.catch(() => {})
  const strips = Object.fromEntries(await Promise.all(names.map(async (n) => [n, await loadStrip(n)] as const))) as Record<(typeof names)[number], Sprite[]>

  let goTo: (i: number, layer?: Layer, guide?: boolean) => Promise<void> = async () => {}
  // The workshop chapter is two stacked sheets, the workbench and the toolbox. The toolbox scrolls
  // its own panel; a drag past either end comes back here as ordinary scroll input.
  const coCreate = section('workshop')
  const workshop = createWorkshopLayers(
    coCreate,
    createWorkshop(coCreate.querySelector<HTMLElement>('.ch-workshop')!, strips.workshop),
    createToolbox(coCreate.querySelector<HTMLElement>('.ch-toolbox')!, [...strips.crt, ...strips.workshop], (delta) => input(delta)),
    {
      // swapping the sheets is a page turn too: it holds the pager until the new one has landed
      begin() {
        if (busy) return false
        busy = true
        armedUntil = 0
        nextbar.hidden = true
        return true
      },
      change: () => updateHud(),
      end() {
        busy = false
        edgeAcc = 0
        cooldownUntil = performance.now() + 650
      },
    },
  )
  /** the workshop chapter on one of its sheets, from wherever you are */
  const openWorkshop = (layer: Layer) => (chapters[index] === workshop ? workshop.show(layer) : goTo(chapters.indexOf(workshop), layer))
  const hero = await opening
  const worlds: Chapter[] = [
    createCart(section('cart'), strips.crt),
    createDungeon(
      section('dungeon'),
      strips.dungeon,
      strips.crt.find((q) => q.subject === 'knight'),
    ),
    createOcean(section('ocean'), strips.ocean),
    createNeon(section('neon'), strips.neon),
    createCthulhu(section('cthulhu'), strips.cthulhu),
  ]
  const outro = createOutro(section('outro'), Object.values(strips).flat(), async (query) => {
    if (busy) return
    await goTo(0)
    if (query !== undefined) hero.submitSearch(query)
    hero.focusSearch?.()
  })
  const extension = createExtensionGuide(outro.el)
  const chapters: Chapter[] = [hero, ...worlds, workshop, outro]
  const areaOf = (c: Chapter): Area => (worlds.includes(c) ? 'worlds' : (c.id as Area))

  const hudHint = $('.hint')
  const navButtons = [...document.querySelectorAll<HTMLButtonElement>('.topnav [data-go]')]
  const worldbar = $<HTMLElement>('.worldbar')
  const worldList = $('.worldbar-list')
  const sndBtn = $<HTMLButtonElement>('.snd-btn')

  const AREAS: Area[] = ['hero', 'worlds', 'workshop', 'outro']
  const AREA_NAME: Record<Area, MessageKey> = { hero: 'nav.atlas', worlds: 'nav.worlds', workshop: 'nav.workshop', outro: 'nav.get' }
  const LAYER_NAME: Record<Layer, MessageKey> = { bench: 'layer.bench', toolbox: 'nav.toolbox' }
  const nextbar = $<HTMLButtonElement>('.nextbar')
  const nextLabel = nextbar.querySelector<HTMLElement>('.nb-label')!
  const nextName = nextbar.querySelector<HTMLElement>('b')!
  const nextFill = nextbar.querySelector<HTMLElement>('.nb-fill')!
  const EDGE = 520

  let index = 0
  let lastWorld = 1
  let busy = false
  // A back/forward gesture can land between the chapter swap and the end of its fade.
  let queuedHash: string | null = null
  function finishTransition() {
    busy = false
    cooldownUntil = performance.now() + 650
    if (queuedHash !== null) {
      const hash = queuedHash
      queuedHash = null
      followHash(hash)
    }
  }
  let cooldownUntil = 0
  let edgeAcc = 0
  let consuming = false
  let edgeDir: 1 | -1 = 1
  let edgeTimer = 0
  let armedUntil = 0

  // ---- sound toggle ----------------------------------------------------------------
  function updateSound() {
    const label = !sound.unlocked ? t('sound.unlock') : sound.muted ? t('sound.off') : t('sound.on')
    sndBtn.querySelector('span')!.textContent = label
    sndBtn.setAttribute('aria-label', label)
    sndBtn.title = label
    sndBtn.classList.toggle('is-locked', !sound.unlocked && !sound.muted)
    sndBtn.classList.toggle('is-off', sound.muted)
    sndBtn.setAttribute('aria-pressed', String(!sound.muted && sound.unlocked))
  }
  sndBtn.addEventListener('click', () => {
    // the same click may have just unlocked audio (capture listener) — then it means "on"
    if (!sound.unlocked || performance.now() - sound.unlockedAt < 1500) {
      sound.setMuted(false)
      sound.unlock()
    } else sound.setMuted(!sound.muted)
    setTimeout(() => sound.click(), 30)
    updateSound()
  })
  sound.onChange(() => {
    updateSound()
    if (!chapters[index].playing?.()) sound.ambience(chapters[index].ambience ?? null)
  })
  updateSound()

  // ---- nav ------------------------------------------------------------------------------
  navButtons.forEach((b, i) => {
    b.addEventListener('click', () => {
      const go = b.dataset.go as Area
      // the workshop button always means the workbench, also when its toolbox is the sheet on screen
      if (go === 'workshop') openWorkshop('bench')
      else goTo(go === 'worlds' ? lastWorld : chapters.findIndex((c) => c.id === go))
    })
    b.addEventListener('pointerenter', () => sound.tick(1500 + i * 160, 0.014))
  })
  const worldButtons = worlds.map((c, k) => {
    const b = document.createElement('button')
    b.type = 'button'
    const num = document.createElement('b')
    num.textContent = c.num
    const name = document.createElement('span')
    const update = () => {
      name.textContent = c.title()
    }
    update()
    onLocaleChange(update)
    b.append(num, name)
    b.addEventListener('click', () => goTo(k + 1))
    b.addEventListener('pointerenter', () => sound.tick(1700 + k * 120, 0.012))
    worldList.append(b)
    return b
  })
  worldbar.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => {
    b.addEventListener('click', () => {
      const k = index - 1 + Number(b.dataset.step)
      goTo(1 + ((k + worlds.length) % worlds.length))
    })
  })

  const HINTS = {
    hero: 'hud.hint.heroHtml',
    worlds: 'hud.hint.worldsHtml',
    workshop: 'hud.hint.workshop',
    outro: 'hud.hint.outroHtml',
  } as const
  /** the sheet of the workshop that is on screen, or null on any other chapter */
  const layerNow = () => (chapters[index] === workshop ? workshop.layer() : null)

  function updateHud() {
    const c = chapters[index]
    const area = areaOf(c)
    navButtons.forEach((b) => {
      b.setAttribute('aria-current', String(b.dataset.go === area))
    })
    worldButtons.forEach((b, k) => {
      b.setAttribute('aria-current', String(worlds[k] === c))
    })
    worldbar.hidden = area !== 'worlds'
    const onToolbox = layerNow() === 'toolbox'
    if (onToolbox) hudHint.innerHTML = t('hud.hint.toolboxHtml')
    else if (area === 'workshop') hudHint.textContent = t(HINTS[area])
    else hudHint.innerHTML = t(HINTS[area])
    document.body.dataset.chapter = c.id
    document.body.dataset.area = area
    // the toolbox sheet keeps the address it had as a chapter of its own
    const onGuide = c === outro && extension.active
    if (onGuide) $('.ase-link').setAttribute('aria-current', 'location')
    else $('.ase-link').removeAttribute('aria-current')
    const hash = onGuide ? 'aseprite' : onToolbox ? 'toolbox' : c.id
    if (queuedHash === null && location.hash.slice(1) !== hash) history.replaceState(null, '', `#${hash}`)
  }

  onLocaleChange(() => {
    updateSound()
    updateHud()
    if (!nextbar.hidden) showNext(Number(nextbar.dataset.dir) === -1 ? -1 : 1, Math.abs(edgeAcc) / EDGE, performance.now() < armedUntil)
  })

  // ---- "there is more this way": the hand-off between the big sections --------------------
  /** the stop before / after the one on screen: what it is called, and how to get there */
  function neighbour(dir: 1 | -1): { name: MessageKey; go: () => void } | null {
    // inside the workshop the next stop can be its other sheet: the toolbox below the workbench
    const other: Layer = dir === 1 ? 'toolbox' : 'bench'
    if (chapters[index] === workshop && workshop.layer() !== other) return { name: LAYER_NAME[other], go: () => workshop.show(other) }
    const area = AREAS[AREAS.indexOf(areaOf(chapters[index])) + dir]
    if (!area) return null
    const to = area === 'worlds' ? (dir === 1 ? 1 : worlds.length) : chapters.findIndex((c) => c.id === area)
    // going back into the workshop lands on its last sheet, the toolbox: say so
    return { name: area === 'workshop' && dir === -1 ? LAYER_NAME.toolbox : AREA_NAME[area], go: () => goTo(to) }
  }
  /** the name of the page that has just been scrolled to its end; null for pages with nothing to scroll */
  function readName(): MessageKey | null {
    const c = chapters[index]
    if (c === workshop) return workshop.layer() === 'toolbox' ? LAYER_NAME.toolbox : null
    return c.atEnd ? AREA_NAME[areaOf(c)] : null
  }
  /** is the chapter on screen the last (dir 1) or first (dir -1) page of its section? */
  function atSectionEdge(dir: 1 | -1) {
    const c = chapters[index]
    if (areaOf(c) === 'hero') return false
    if (areaOf(c) !== 'worlds') return true
    return c === (dir === 1 ? worlds[worlds.length - 1] : worlds[0])
  }
  function showNext(dir: 1 | -1, progress: number, armed = false) {
    const n = neighbour(dir)
    if (!n) return
    nextbar.hidden = false
    nextbar.dataset.dir = String(dir)
    nextbar.classList.toggle('is-charging', progress > 0 || armed)
    const read = readName()
    nextLabel.textContent = armed
      ? t('nav.pressAgain', { key: dir === 1 ? '↓' : '↑' })
      : dir === 1
        ? progress > 0
          ? t('nav.scrollOn')
          : read
            ? t('nav.finished', { area: t(read) })
            : t('nav.nextStop')
        : t('nav.scrollBack')
    nextName.textContent = t(n.name)
    nextFill.style.transform = `scaleX(${armed ? 1 : Math.min(1, progress)})`
  }
  /** resting state: a quiet pointer onward whenever the current section has nothing left to scroll */
  function restNext() {
    const c = chapters[index]
    edgeAcc = 0
    const end = !busy && !c.playing?.() && atSectionEdge(1) && (c.atEnd?.() ?? true) && neighbour(1)
    if (end) showNext(1, 0)
    else nextbar.hidden = true
  }
  function pushEdge(delta: number) {
    const dir = delta > 0 ? 1 : -1
    const n = neighbour(dir)
    if (!n || !atSectionEdge(dir)) return
    if (dir !== edgeDir) edgeAcc = 0
    edgeDir = dir
    edgeAcc += delta
    showNext(dir, Math.abs(edgeAcc) / EDGE)
    clearTimeout(edgeTimer)
    if (Math.abs(edgeAcc) >= EDGE) {
      edgeAcc = 0
      sound.select()
      n.go()
      return
    }
    sound.tick(900 + (Math.abs(edgeAcc) / EDGE) * 900, 0.01)
    edgeTimer = window.setTimeout(restNext, 900)
  }
  /** keyboard version: the first press arms the hand-off, the second one goes */
  function keyEdge(dir: 1 | -1) {
    const n = neighbour(dir)
    if (!n || !atSectionEdge(dir) || busy) return
    const now = performance.now()
    if (now < armedUntil && dir === edgeDir) {
      armedUntil = 0
      sound.select()
      n.go()
      return
    }
    edgeDir = dir
    armedUntil = now + 2600
    showNext(dir, 0, true)
    sound.tick(1400, 0.02)
    clearTimeout(edgeTimer)
    edgeTimer = window.setTimeout(restNext, 2600)
  }
  nextbar.addEventListener('click', () => {
    neighbour(Number(nextbar.dataset.dir) === -1 ? -1 : 1)?.go()
  })
  window.setInterval(() => {
    if (edgeAcc === 0 && performance.now() > armedUntil) restNext()
  }, 300)

  /** the copy of a chapter steps in, line by line, each time the chapter comes on */
  function reveal(el: HTMLElement) {
    if (reducedMotion) return
    const items = el.querySelectorAll('.world-copy > *, .ws-head > *, .ws-tools > *, .outro-box > *, .outro-cards > *')
    if (!items.length) return
    gsap.fromTo(
      items,
      { opacity: 0, y: 16 },
      { opacity: 1, y: 0, duration: 0.3, ease: 'steps(4)', stagger: 0.045, delay: 0.12, overwrite: true, clearProps: 'opacity,transform' },
    )
  }

  function activate(i: number, dir: 1 | -1, guide: boolean) {
    chapters[index].leave?.()
    chapters[index].el.classList.remove('is-active')
    index = i
    if (areaOf(chapters[i]) === 'worlds') lastWorld = i
    chapters[index].el.classList.add('is-active')
    extension.show(chapters[index] === outro && guide)
    chapters[index].enter?.(dir)
    sound.ambience(chapters[index].ambience ?? null)
    updateHud()
    reveal(chapters[index].el)
    armedUntil = 0
    nextbar.hidden = true
  }

  goTo = async (i: number, layer?: Layer, guide = false) => {
    if (busy || i < 0 || i >= chapters.length) return
    if (i === index) {
      if (chapters[i] === outro && extension.active !== guide) {
        extension.show(guide)
        if (!guide) $('.outro-ase').focus({ preventScroll: true })
        updateHud()
      }
      return
    }
    busy = true
    const dir: 1 | -1 = i > index ? 1 : -1
    const target = chapters[i]
    // the workshop is entered from its near side unless a sheet was asked for: the workbench on the way down, the toolbox on the way back up
    if (target === workshop) workshop.place(layer ?? (dir === 1 ? 'bench' : 'toolbox'))
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    await runTransition(reducedMotion ? 'fade' : target.transition, {
      color: target.color,
      dir,
      oldEl: chapters[index].el,
      newEl: () => target.el,
      swap: () => activate(i, dir, guide),
    })
    edgeAcc = 0
    finishTransition()
  }

  /**
   * Route scroll-like input. Every page gets it first; only the worlds
   * page on to the next world once the current one is done with it.
   */
  function input(delta: number) {
    if (busy) return
    const c = chapters[index]
    if (c.playing?.()) return
    if (c.consume?.(delta)) {
      edgeAcc = 0
      consuming = true
      return
    }
    if (areaOf(c) === 'hero') return
    // the chapter just hit its end: hold briefly so scroll momentum
    // doesn't skip the final frame of that chapter
    if (consuming) {
      consuming = false
      cooldownUntil = performance.now() + 700
    }
    if (performance.now() < cooldownUntil) return
    const dir = delta > 0 ? 1 : -1
    // leaving a whole section takes a deliberate, visible push; world to world is a short one
    if (atSectionEdge(dir)) return pushEdge(delta)
    edgeAcc += delta
    if (Math.abs(edgeAcc) > 90) {
      const next = index + Math.sign(edgeAcc)
      edgeAcc = 0
      if (next >= 1 && next <= worlds.length) goTo(next)
    }
  }

  window.addEventListener(
    'wheel',
    (e) => {
      // let scrollable panels (workshop side, outro) scroll natively
      const t = e.target as HTMLElement
      if (e.defaultPrevented || t.closest?.('[data-scroll]')) return
      e.preventDefault()
      const d = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY
      input(Math.max(-220, Math.min(220, d)))
    },
    { passive: false },
  )

  // touches on elements that handle their own gestures (the planet, tool canvases) don't page
  let touchY: number | null = null
  window.addEventListener(
    'touchstart',
    (e) => {
      const own = (e.target as HTMLElement).closest?.('[data-own-touch], [data-scroll], input, button, a, label')
      touchY = own || areaOf(chapters[index]) === 'hero' ? null : e.touches[0].clientY
    },
    { passive: true },
  )
  window.addEventListener(
    'touchmove',
    (e) => {
      if (touchY === null) return
      const y = e.touches[0].clientY
      input((touchY - y) * 2.4)
      touchY = y
    },
    { passive: true },
  )
  window.addEventListener('touchend', () => (touchY = null))

  /** Keys step through a world's internal progress in chunks, then on to the next world. */
  function keyStep(dir: 1 | -1) {
    const c = chapters[index]
    if (areaOf(c) !== 'worlds') return keyEdge(dir)
    const onward = () => (atSectionEdge(dir) ? keyEdge(dir) : goTo(index + dir))
    if (c.consume) {
      let n = 0
      const id = setInterval(() => {
        if (!c.consume?.(dir * 120) || ++n >= 4) {
          clearInterval(id)
          if (n === 0) onward()
        }
      }, 40)
    } else onward()
  }

  window.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return
    const t = e.target as HTMLElement
    if (t instanceof HTMLInputElement && t.type !== 'checkbox') {
      if (e.key === 'Escape') t.blur()
      return
    }
    if (chapters[index].playing?.() || e.defaultPrevented) return
    if (e.key === '/') {
      e.preventDefault()
      if (index === 0) hero.focusSearch?.()
      else goTo(0).then(() => hero.focusSearch?.())
      return
    }
    const area = areaOf(chapters[index])
    if (area === 'hero') return
    if (area === 'outro' && t.closest('.outro-box, .ase-guide') && ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'].includes(e.key)) return
    if (['ArrowDown', 'PageDown'].includes(e.key) || (e.key === ' ' && area === 'worlds' && !(t instanceof HTMLButtonElement))) {
      e.preventDefault()
      keyStep(1)
    } else if (['ArrowUp', 'PageUp'].includes(e.key)) {
      e.preventDefault()
      keyStep(-1)
    }
  })

  $('.logo').addEventListener('click', (e) => {
    e.preventDefault()
    goTo(0)
  })
  function destination(hash: string) {
    const guide = hash === '#aseprite'
    const layer: Layer | undefined = hash === '#toolbox' ? 'toolbox' : hash === '#workshop' ? 'bench' : undefined
    const id = guide ? 'outro' : layer ? 'workshop' : hash.slice(1)
    return { area: chapters.findIndex((c) => c.id === id), layer, guide }
  }
  function followHash(hash: string) {
    if (busy) {
      queuedHash = hash
      return
    }
    const { area, layer, guide } = destination(hash)
    if (layer) return openWorkshop(layer)
    if (area >= 0) void goTo(area, undefined, guide)
  }
  window.addEventListener('hashchange', () => followHash(location.hash))
  const { area, layer: startLayer, guide: startGuide } = destination(location.hash)
  if (startLayer) workshop.place(startLayer)
  const start = Math.max(0, area)
  index = start
  if (areaOf(chapters[start]) === 'worlds') lastWorld = start
  chapters.forEach((c, i) => {
    i !== start && c.leave?.()
  })
  chapters[start].el.classList.add('is-active')
  extension.show(startGuide)
  chapters[start].enter?.(1)
  sound.ambience(chapters[start].ambience ?? null)
  updateHud()
  reveal(chapters[start].el)
  document.body.classList.add('is-ready')
  // The hero restores its own search and selection together. Only hydrate a direct workshop link here.
  if (startLayer !== 'bench') return
  const params = new URLSearchParams(location.search)
  const cell = Number(params.get('cell'))
  if (/^\d+$/.test(params.get('cell') ?? '') && Number.isSafeInteger(cell) && cell < (await loadMeta()).side ** 2) {
    const info = await cellInfo(cell)
    if (!info || chapters[index] !== chapters[start]) return
    const image = await spriteCanvas(cell)
    if (image && chapters[index] === chapters[start]) workshop.load(image, info.caption)
  }
}

boot().catch((err) => {
  console.error(err)
  document.body.classList.add('is-failed')
  const error = document.createElement('p')
  error.style.cssText = 'position:fixed;bottom:16px;left:16px;color:#f66;z-index:99'
  const update = () => {
    error.textContent = t('boot.failed', { error: err.message })
  }
  update()
  onLocaleChange(update)
  document.body.append(error)
})
