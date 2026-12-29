import '../styles/base.css'
import './explore.css'
import { type CellInfo, cellInfo, hasChineseCaptions, loadMeta, spriteCanvas, useChineseCaptions } from '../atlas'
import { sound } from '../audio'
import { formatInt, getLocale, initLocale, t } from '../i18n'
import { englishExamples, scenes, styles, suggestions } from '../i18n/messages/explore'
import { zhLabel } from '../search-zh'
import { reducedMotion } from '../types'
import { suggestedStyles } from './assets'
import { warmSearch } from './correction'
import type { SearchHit } from './engine/search'
import { bindFavorites } from './favorites'
import { bindModelDownload } from './model-controls'
import { active, createSearch, type Filters, type Method, readFilters, searchParams } from './search'
import { exportSheet } from './sheet'
import { thumbnail } from './thumbnails'
import { createWorld, type Region } from './world'

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const form = $<HTMLFormElement>('#find')
const input = $<HTMLInputElement>('input[name=q]')
const style = $<HTMLSelectElement>('#style')
const mode = $<HTMLSelectElement>('#mode')
const status = $('#status')
const retry = $('#retry')
const retrieval = $('#retrieval')
const correctionNote = $('#correction')
const literal = $<HTMLButtonElement>('#literal')
const applyResults = $<HTMLButtonElement>('#apply-results')
const clear = $('#clear')
const lock = $('#lock')
const results = $('#results')
const matches = $('#matches')
const samples = $('#samples')
const tooltip = $('#tooltip')
const sheet = $<HTMLButtonElement>('#export')
const select = $<HTMLButtonElement>('#select')
const clearSelection = $<HTMLButtonElement>('#clear-selection')
const detail = $<HTMLDialogElement>('#detail')
const shareUrl = $<HTMLInputElement>('#share-url')
const previewState = $('#preview-state')
const library = $<HTMLDialogElement>('#library')
const credits = $<HTMLDialogElement>('#about')
const search = createSearch(() => {
  unloadModel.hidden = true
  $('#model-info').textContent = t('explore.modelFailed')
})
const space = import.meta.env.VITE_SPACE === '1'
// The Space has one page, in Chinese unless ?lang=en asks for English.
const wantsEnglish = space ? new URLSearchParams(location.search).get('lang') === 'en' : location.pathname.startsWith('/en/')
initLocale({ locale: wantsEnglish ? 'en' : 'zh-CN', keepPath: true })
const english = getLocale() === 'en'
const root = (space ? 'https://pixelatlas.org' : '') + (english ? '/en/' : '/')
// The same view also ships inside a single-page Hugging Face Space.
if (space) $<HTMLAnchorElement>('#aseprite-guide').href = `${root}#aseprite`
const title = (r: Region) => (english ? r.en : r.zh)
const subjectName = (subject: string) => (english ? subject : zhLabel(subject) || subject)
const soundButton = $<HTMLButtonElement>('#sound')
const language = $<HTMLAnchorElement>('#language')
language.textContent = t('explore.other')
if (space)
  for (const link of document.querySelectorAll<HTMLAnchorElement>('#atlas-link,#views a,#planet,#continent,#workshop')) {
    link.target = '_blank'
    link.rel = 'noopener'
  }
function drawSound() {
  soundButton.textContent = sound.muted ? t('explore.muted') : t('explore.sound')
  soundButton.setAttribute('aria-label', sound.muted ? t('explore.enable') : t('explore.silence'))
  soundButton.title = soundButton.getAttribute('aria-label')!
  soundButton.setAttribute('aria-pressed', String(!sound.muted))
}
drawSound()
soundButton.onclick = () => {
  sound.setMuted(!sound.muted)
  drawSound()
  sound.click()
}
// The hum of the home map, only fainter. It waits for the first click or key press.
const hum = () => sound.ambience(sound.muted ? null : 'explore')
sound.onChange(hum)
hum()

for (const [key, zh, en] of styles) style.add(new Option(english ? en : zh, key))
let subject: string | undefined
let similar: number | undefined
let routeCell: number | undefined
let lastRequest: string | undefined
let world: ReturnType<typeof createWorld> | undefined
let loading = true
let placed = false
let mapFailed = false
type SearchResult = { hits: SearchHit[]; filters: Filters; method: Method; elapsed: number; correction?: string }
/** A query the visitor asked for as typed, after it had been corrected. */
let literalQuery: string | undefined
let displayed: SearchResult | undefined
let pending: SearchResult | undefined
let group = -1,
  page = 0
let job: AbortController | undefined
const selected = new Set<number>()
let selecting = false
let visible: SearchHit[] = []
let highlight: number | undefined
let timer = 0
let hoverTimer = 0
let previewJob = 0
let inspecting = false
let selection: CellInfo | undefined
let run = 0
let filling = 0
const kit = $<HTMLButtonElement>('#kit')
let useKit = false
const scene = () => (subject || similar !== undefined ? undefined : scenes.find((s) => s.match.test(input.value.trim())))
const filters = (): Filters => ({
  query: input.value.trim(),
  style: style.value,
  subject,
  similar,
  explore: mode.value === 'explore' || undefined,
  parts: useKit ? scene()?.parts.map(([term]) => term) : undefined,
})

function syncLinks(push = false) {
  const params = searchParams(filters())
  if (routeCell !== undefined) params.set('cell', String(routeCell))
  const planet = new URLSearchParams({ v: 'planet' })
  const continent = new URLSearchParams({ v: 'continent' })
  params.forEach((value, key) => {
    if (key === 'cell' || key === 'q') planet.set(key, value)
    continent.set(key, value)
  })
  for (const link of document.querySelectorAll<HTMLAnchorElement>('#atlas-link,#planet,[data-world=planet]')) link.href = `${root}?${planet}#hero`
  for (const link of document.querySelectorAll<HTMLAnchorElement>('#continent,[data-world=continent]')) link.href = `${root}?${continent}#hero`
  const alt = new URLSearchParams(params)
  if (space) (english ? params : alt).set('lang', 'en')
  const qs = (p: URLSearchParams) => (p.size ? `?${p}` : '')
  language.href = (space ? location.pathname : english ? '/explore/' : '/en/explore/') + qs(alt)
  $<HTMLAnchorElement>('#detail-language').href = language.href
  const path = location.pathname + qs(params)
  shareUrl.value = new URL(path, location.href).href
  if (push) history.pushState({ exploreDetail: true }, '', path)
  else if (location.href !== shareUrl.value) history.replaceState(routeCell === undefined ? null : history.state, '', path)
}

function clearPreview() {
  ++previewJob
  routeCell = undefined
  selection = undefined
  inspecting = false
  previewState.hidden = true
  detail.close()
  hideTip()
}

function dismiss() {
  clearPreview()
  if (history.state?.exploreDetail) history.back()
  else syncLinks()
}

function restore() {
  clearPreview()
  credits.close()
  library.close()
  const params = new URLSearchParams(location.search)
  const f = readFilters(
    params,
    styles.map(([id]) => id),
  )
  input.value = f.query
  style.value = f.style
  mode.value = f.explore ? 'explore' : 'precise'
  subject = f.subject
  similar = f.similar
  useKit = params.get('kit') === '1'
  const cell = params.get('cell')
  if (cell && /^\d{1,9}$/.test(cell)) routeCell = Number(cell)
  // Closing a preview by going back must retain the page, group and checked sprites.
  if (lastRequest !== searchParams(filters()).toString()) {
    lastRequest = undefined
    displayed = undefined
    display()
    update()
  } else syncLinks()
  if (routeCell !== undefined) void inspect(routeCell)
}

window.addEventListener('popstate', restore)
detail.oncancel = (event) => {
  event.preventDefault()
  dismiss()
}
$('#preview-close').onclick = dismiss
function offerLink() {
  $('#detail-status').textContent = t('explore.copyManually')
  shareUrl.hidden = false
  shareUrl.focus()
  shareUrl.select()
}
const share = $('#share')
share.hidden = typeof navigator.share !== 'function'
share.onclick = async () => {
  const id = previewJob
  try {
    await navigator.share({ title: document.title, url: shareUrl.value })
  } catch (error) {
    if (id === previewJob && !(error instanceof DOMException && error.name === 'AbortError')) offerLink()
  }
}
$('#copy-link').onclick = async () => {
  const id = previewJob
  try {
    await navigator.clipboard.writeText(shareUrl.value)
    if (id !== previewJob) return
    shareUrl.hidden = true
    $('#detail-status').textContent = t('ext.copied')
  } catch {
    if (id === previewJob) offerLink()
  }
}
const showFavorite = bindFavorites(inspect, subjectName)
kit.onclick = () => {
  useKit = !useKit
  update()
}
function setStatus(value: string, action?: () => void) {
  status.textContent = value
  retry.hidden = !action
  retry.onclick = action ?? null
  // Short landscape screens move this one notice below the continents.
  form.toggleAttribute('data-map-error', action === loadMap)
}
function overviewStatus() {
  if (loading) setStatus(t(placed ? 'explore.detailing' : 'explore.loading'))
  else if (mapFailed) setStatus(t('explore.mapError'), loadMap)
  else setStatus('')
}
// Many captions only repeat the subject.
const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

function hideTip() {
  highlight = undefined
  clearTimeout(hoverTimer)
  tooltip.hidden = true
}
function hover(cell: number | undefined, point: { x: number; y: number }, label?: string) {
  if (detail.open || inspecting) return
  if (highlight === cell) return
  hideTip()
  if (cell === undefined) return
  highlight = cell
  const show = (name: string, caption: string, image?: HTMLCanvasElement | null, note = '') => {
    if (highlight !== cell) return
    tooltip.replaceChildren()
    if (image) tooltip.append(image)
    const copy = document.createElement('div')
    const b = document.createElement('strong')
    b.textContent = name + note
    copy.append(b)
    if (!sameText(name, caption)) copy.append(caption)
    tooltip.append(copy)
    tooltip.hidden = false
    tooltip.style.left = `${Math.max(8, Math.min(point.x + 14, innerWidth - tooltip.offsetWidth - 12))}px`
    const top = point.y < innerHeight * 0.5 ? point.y + 22 : point.y - tooltip.offsetHeight - 18
    tooltip.style.top = `${Math.max(8, Math.min(top, innerHeight - tooltip.offsetHeight - 8))}px`
  }
  if (label) show(subjectName(label), label)
  hoverTimer = window.setTimeout(async () => {
    try {
      const [info, image] = await Promise.all([cellInfo(cell), spriteCanvas(cell)])
      if (info) {
        const zh = !english && info.captionZh
        const note = zh && info.captionZhStatus === 'candidate' ? ` · ${t('explore.candidate')}` : ''
        show(subjectName(info.subject), zh || info.caption, image, note)
      }
    } catch {
      /* Keep the subject visible if the caption tile cannot be fetched. */
    }
  }, 150)
}

function showCaption(info: CellInfo) {
  const caption = $('#caption')
  const translation = $<HTMLDetailsElement>('#translation')
  const summary = $('#translation summary')
  const other = $('#translation p')
  const zh = !english && info.captionZh
  caption.lang = zh ? 'zh-CN' : 'en'
  caption.textContent = zh || info.caption
  caption.hidden = sameText(caption.textContent, subjectName(info.subject))
  translation.hidden = !info.captionZh && (!english || !hasChineseCaptions)
  const label = english ? t('explore.chinese') : t('explore.original')
  summary.textContent = info.captionZhStatus === 'candidate' ? `${t('explore.candidate')} · ${label}` : label
  other.lang = english ? 'zh-CN' : 'en'
  other.textContent = english ? (info.captionZh ?? '') : info.caption
  translation.ontoggle = async () => {
    if (!translation.open || !english || !hasChineseCaptions || info.captionZh) return
    translation.ontoggle = null
    other.lang = 'en'
    other.textContent = '…'
    const translated = await cellInfo(info.cell, true).catch(() => undefined)
    if (selection !== info) return
    if (translated?.captionZh) showCaption(translated)
    else other.textContent = t('explore.noTranslation')
  }
}

function drawLocation(info: CellInfo) {
  const region = world?.regionOf(info.cell)
  $('#location').textContent = `${region ? `${title(region)}  ·  ` : ''}#${info.id}`
  $('#locate').hidden = !world
}

async function inspect(cell: number) {
  hideTip()
  const push = routeCell === undefined
  routeCell = cell
  syncLinks(push)
  const id = ++previewJob
  inspecting = true
  previewState.hidden = false
  $('#preview-state span').textContent = t('explore.opening')
  $('#preview-retry').hidden = true
  try {
    const meta = await loadMeta()
    if (id !== previewJob) return
    if (cell >= meta.side ** 2) throw new Error('Invalid cell')
    const [info, image] = await Promise.all([cellInfo(cell, false), spriteCanvas(cell)])
    if (id !== previewJob) return
    if (!info || !image) throw new Error('Missing sprite')
    selection = info
    const ctx = $<HTMLCanvasElement>('#detail canvas').getContext('2d')!
    ctx.clearRect(0, 0, 16, 16)
    ctx.drawImage(image, 0, 0)
    $('#detail h2').textContent = subjectName(info.subject)
    $<HTMLDetailsElement>('#translation').open = false
    showCaption(info)
    if (useChineseCaptions()) {
      void cellInfo(cell, true)
        .then((translated) => {
          if (id === previewJob && translated?.captionZh) showCaption(translated)
        })
        .catch(() => {
          // The English original is already visible.
        })
    }
    drawLocation(info)
    showFavorite(info)
    shareUrl.hidden = true
    $('#detail-status').textContent = ''
    $<HTMLAnchorElement>('#workshop').href = `${root}?cell=${cell}#workshop`
    const link = $<HTMLAnchorElement>('#download')
    link.href = image.toDataURL()
    link.download = `pixel-atlas-${info.id}.png`
    sound.select()
    previewState.hidden = true
    detail.showModal()
    detail.scrollTop = 0
    inspecting = false
    const hints = $('#style-hints')
    hints.hidden = true
    hints.replaceChildren(t('explore.hints'))
    const ids = await suggestedStyles(info.id)
    if (id !== previewJob || !detail.open) return
    for (const [key, zh, en] of styles) {
      if (!key || !ids.includes(key)) continue
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = english ? en : zh
      b.onclick = () => {
        clearPreview()
        subject = undefined
        similar = undefined
        input.value = ''
        style.value = key
        fold(false)
        style.focus({ preventScroll: true })
        update()
      }
      hints.append(b)
    }
    hints.hidden = !hints.childElementCount
  } catch {
    if (id === previewJob) {
      $('#preview-state span').textContent = t('explore.missing')
      $('#preview-retry').hidden = false
      $('#preview-retry').onclick = () => inspect(cell)
    }
  } finally {
    if (id === previewJob) inspecting = false
  }
}
for (const dialog of [credits, library, detail]) {
  const close = dialog === detail ? dismiss : () => dialog.close()
  dialog.querySelector<HTMLButtonElement>('[data-close]')!.onclick = close
  dialog.onclick = (e) => {
    if (e.target !== dialog) return
    const rect = dialog.getBoundingClientRect()
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) close()
  }
}
// Another dialog can be opened while an atlas tile is still in flight.
function cancelOpening() {
  if (routeCell === undefined) return
  clearPreview()
  syncLinks()
}
$('#saved').addEventListener('click', cancelOpening)
$('#credits').onclick = $('#model-settings').onclick = () => {
  cancelOpening()
  credits.showModal()
}
const picker = $<HTMLInputElement>('#model-files')
const chooseModel = $<HTMLButtonElement>('#choose-model')
const unloadModel = $<HTMLButtonElement>('#unload-model')
const state = $('#model-state')
const defaultModel = import.meta.env.VITE_ENCODER_BASE?.trim() ? 'explore.modelConfigured' : 'explore.modelNone'
$('#model-info').textContent = t(defaultModel)
bindModelDownload($('#model-download'), search, () => update())
chooseModel.onclick = () => picker.click()
picker.onchange = async () => {
  const files = Array.from(picker.files ?? [])
  picker.value = ''
  if (!files.length) return
  chooseModel.disabled = unloadModel.disabled = true
  state.textContent = t('explore.checking')
  try {
    const model = await search.useFiles(files)
    $('#model-info').textContent = model === 'v3' ? t('explore.modelV3') : t('explore.modelCustom')
    state.textContent = ''
    unloadModel.hidden = false
    update()
  } catch {
    state.textContent = t('explore.invalid')
  } finally {
    chooseModel.disabled = unloadModel.disabled = false
  }
}
unloadModel.onclick = () => {
  search.unload()
  state.textContent = t('explore.files')
  unloadModel.hidden = true
  $('#model-info').textContent = t(defaultModel)
  update()
}
$('#similar').onclick = () => {
  if (!selection) return
  subject = undefined
  similar = selection.cell
  clearPreview()
  input.value = ''
  style.value = ''
  fold(false)
  $('.glass').focus({ preventScroll: true })
  update()
}
$('#pin').onclick = () => {
  if (!selection) return
  similar = undefined
  subject = selection.subject
  clearPreview()
  input.value = ''
  fold(false)
  style.focus({ preventScroll: true })
  update()
}
$('#locate').onclick = () => {
  if (!selection) return
  const { cell } = selection
  clearPreview()
  reset()
  world?.locate(cell)
}
function reset() {
  subject = undefined
  similar = undefined
  input.value = ''
  style.value = ''
  update()
}
lock.onclick = () => {
  subject = undefined
  similar = undefined
  update()
}
clear.onclick = reset
function choose(text: string) {
  subject = undefined
  similar = undefined
  style.value = ''
  input.value = text
  useKit = !!scene()
  sound.click()
  update()
}
const examples: { text: string; strip?: string }[] = suggestions.map(([strip, zh, en]) => ({ strip, text: english ? en : zh }))
// The Chinese page shows that English descriptions work too. The scene kit stays last.
if (!english) examples.splice(-1, 0, ...englishExamples.map((text) => ({ text })))
for (const { text, strip } of examples) {
  const b = document.createElement('button')
  b.type = 'button'
  const icon = document.createElement('i')
  if (strip) {
    icon.style.backgroundImage = `url(/data/ch_${strip}.png)`
    if (strip === 'workshop') icon.style.backgroundPosition = '53.3333% 0'
  } else {
    b.lang = 'en'
    icon.textContent = 'EN'
    icon.setAttribute('aria-hidden', 'true')
  }
  b.append(icon, text)
  b.onclick = () => choose(text)
  samples.append(b)
}
function paintSelection() {
  select.setAttribute('aria-pressed', String(selecting))
  select.disabled = clearSelection.disabled = !!job
  clearSelection.hidden = !selected.size
  if (!job) {
    sheet.disabled = selecting && !selected.size
    sheet.textContent = selecting || selected.size ? t('explore.exportSelected', { n: selected.size }) : t('explore.sheet', { n: visible.length })
  }
  for (const b of matches.querySelectorAll<HTMLButtonElement>('button')) {
    const checked = selected.has(Number(b.dataset.cell))
    b.classList.toggle('checked', checked)
    if (selecting) b.setAttribute('aria-pressed', String(checked))
    else b.removeAttribute('aria-pressed')
    if (checked) b.setAttribute('aria-description', t('explore.selected'))
    else b.removeAttribute('aria-description')
  }
}
function toggleCell(cell: number) {
  if (job) return
  const removed = selected.delete(cell)
  if (!removed) selected.add(cell)
  sound.tick(removed ? 1200 : 1900, 0.03)
  hideTip()
  paintSelection()
}
select.onclick = () => {
  selecting = !selecting
  paintSelection()
}
clearSelection.onclick = () => {
  selected.clear()
  selecting = false
  paintSelection()
  select.focus({ preventScroll: true })
}

function pageSize() {
  const box = matches.getBoundingClientRect()
  const mobile = innerWidth < 760
  const columns = Math.max(1, Math.min(12, Math.floor(box.width / (mobile ? 52 : 74))))
  const rows = Math.max(1, Math.min(7, Math.floor(box.height / (mobile ? 56 : 74))))
  const size = Math.max(16, Math.min(64, Math.floor((Math.min(box.width / columns, box.height / rows) - 10) / 16) * 16))
  matches.style.setProperty('--cols', String(columns))
  matches.style.setProperty('--rows', String(rows))
  matches.style.setProperty('--size', `${size}px`)
  return columns * rows
}

function showPage(keepFocus = false) {
  const size = pageSize()
  const focused = document.activeElement
  const focusedCell = keepFocus && focused instanceof HTMLButtonElement && matches.contains(focused) ? Number(focused.dataset.cell) : undefined
  const index = visible.findIndex((hit) => hit.cell === focusedCell)
  if (index >= 0) page = Math.floor(index / size)
  const pages = Math.ceil(visible.length / size)
  page = Math.max(0, Math.min(page, pages - 1))
  const rows = visible.slice(page * size, (page + 1) * size)
  $('#page').textContent = `${page + 1} / ${pages}`
  $<HTMLButtonElement>('#prev').disabled = !page
  $<HTMLButtonElement>('#next').disabled = page >= pages - 1
  const old = new Map(Array.from(matches.querySelectorAll<HTMLButtonElement>('button'), (b) => [Number(b.dataset.cell), b]))
  if (keepFocus && old.size === rows.length && rows.every(({ cell }, i) => Number((matches.children[i] as HTMLElement).dataset.cell) === cell)) return
  hideTip()
  const id = ++filling
  const origin = new Map(Array.from(old, ([key, b]) => [key, b.getBoundingClientRect()]))
  const buttons = rows.map(({ cell, subject: label }, i) => {
    const b = old.get(cell) ?? document.createElement('button')
    b.type = 'button'
    b.tabIndex = i === 0 ? 0 : -1
    b.dataset.cell = String(cell)
    b.setAttribute('aria-label', `${subjectName(label)} · ${cell}`)
    b.onclick = (event) => {
      if (selecting || event.ctrlKey || event.metaKey || event.shiftKey) toggleCell(cell)
      else void inspect(cell)
    }
    b.onpointerenter = (e) => {
      if (e.pointerType !== 'mouse') return
      sound.tick(1700 + (i % 12) * 70, 0.01)
      hover(cell, e, label)
    }
    b.onfocus = () => {
      const previous = matches.querySelector<HTMLButtonElement>('button[tabindex="0"]')
      if (previous && previous !== b) previous.tabIndex = -1
      b.tabIndex = 0
      if (!b.matches(':focus-visible')) return
      const r = b.getBoundingClientRect()
      hover(cell, { x: r.x + r.width / 2, y: r.y + r.height / 2 }, label)
    }
    b.onpointerleave = hideTip
    b.onblur = hideTip
    return b
  })
  matches.replaceChildren(...buttons)
  paintSelection()
  if (index >= 0 && focused instanceof HTMLButtonElement) focused.focus({ preventScroll: true })
  const positions = buttons.map((b) => b.getBoundingClientRect())
  let next = 0
  const load = async () => {
    while (next < rows.length && id === filling) {
      const i = next++,
        { cell } = rows[i],
        b = buttons[i]
      try {
        if (!b.querySelector('canvas')) {
          const sprite = await thumbnail(rows[i])
          if (id !== filling) return
          if (!sprite) throw new Error('Missing thumbnail')
          b.replaceChildren(sprite)
        }
        if (!reducedMotion) {
          const p = positions[i],
            before = origin.get(cell)
          const source = before ? { x: before.left + before.width / 2, y: before.top + before.height / 2 } : world?.cellPoint(cell)
          const x = (source?.x ?? innerWidth / 2) - p.left - p.width / 2,
            y = (source?.y ?? innerHeight / 2) - p.top - p.height / 2
          b.animate(
            [
              { transform: `translate(${x}px,${y}px) scale(${before ? 1 : 0.2})`, opacity: 0.3 },
              { transform: 'translate(0,0) scale(1)', opacity: 1 },
            ],
            { duration: before ? 220 : 320, delay: before ? 0 : Math.min(180, i * 8), easing: 'cubic-bezier(.18,.8,.23,1)', fill: 'backwards' },
          )
        }
      } catch {
        if (id === filling) {
          b.textContent = '↻'
          b.onclick = () => showPage()
          b.setAttribute('aria-label', t('explore.retry'))
        }
      }
    }
  }
  for (let i = 0; i < 6; i++) void load()
}

matches.onkeydown = (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || !(event.target instanceof HTMLButtonElement)) return
  const button = event.target
  if (event.key === ' ' && !selecting) {
    event.preventDefault()
    if (!event.repeat) toggleCell(Number(button.dataset.cell))
    return
  }
  const columns = Number(matches.style.getPropertyValue('--cols'))
  const size = columns * Number(matches.style.getPropertyValue('--rows'))
  const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns, PageUp: -size, PageDown: size }
  const delta = steps[event.key]
  if (!delta) return
  event.preventDefault()
  const index = visible.findIndex((hit) => hit.cell === Number(button.dataset.cell))
  const next = Math.max(0, Math.min(visible.length - 1, index + delta))
  if (Math.floor(next / size) !== page) {
    page = Math.floor(next / size)
    sound.flip()
    showPage()
  }
  matches.querySelector<HTMLButtonElement>(`[data-cell="${visible[next].cell}"]`)?.focus({ preventScroll: true })
}

// Send outgoing sprites back to their own region without blocking the next query.
function scatter() {
  if (!world || reducedMotion || results.hidden) return
  const view = world
  const frames = Array.from(matches.querySelectorAll('canvas'), (sprite) => {
    const rect = sprite.getBoundingClientRect()
    const destination = view.cellPoint(Number(sprite.parentElement?.dataset.cell))
    return { sprite, rect, destination }
  })
  sound.whoosh(0.32, false)
  for (const [i, { sprite, rect, destination }] of frames.entries()) {
    sprite.style.cssText = `position:fixed;pointer-events:none;left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px`
    document.body.append(sprite)
    const dx = destination.x - rect.left - rect.width / 2,
      dy = destination.y - rect.top - rect.height / 2
    const motion = sprite.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${dx}px,${dy}px) scale(.1)`, opacity: 0.25 }], {
      duration: 260,
      delay: Math.min(120, i * 5),
      easing: 'ease-in',
    })
    motion.onfinish = motion.oncancel = () => sprite.remove()
  }
}

function display() {
  results.inert = false
  const snapshot = displayed
  const current = snapshot?.hits ?? []
  const regions = new Map<number, string>()
  const pack = snapshot?.filters.parts && scenes.find((s) => s.match.test(snapshot.filters.query))
  for (const hit of current) {
    const region = world?.regionOf(hit.cell)
    if (pack && hit.part !== undefined && pack.parts[hit.part]) regions.set(hit.part, pack.parts[hit.part][english ? 2 : 1])
    else if (region) regions.set(region.id, title(region))
  }
  if (!regions.has(group)) group = -1
  visible = group < 0 ? current : current.filter((h) => (h.part ?? world?.regionOf(h.cell)?.id) === group)
  const groups = $('#groups')
  groups.replaceChildren()
  groups.hidden = regions.size < 2
  if (regions.size > 1)
    for (const [id, name] of [[-1, t('explore.all')], ...regions] as [number, string][]) {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = name
      b.setAttribute('aria-pressed', String(group === id))
      b.onclick = () => {
        group = id
        page = 0
        sound.flip()
        display()
        groups.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
      }
      groups.append(b)
    }
  results.hidden = !visible.length
  $('#zoom').hidden = !!visible.length || !world
  world?.highlight(visible.map((h) => h.cell))
  if (!visible.length) {
    filling++
    matches.replaceChildren()
    return
  }
  showPage()
}
$('#prev').onclick = () => {
  page--
  sound.flip()
  showPage()
}
$('#next').onclick = () => {
  page++
  sound.flip()
  showPage()
}
sheet.onclick = () => {
  if (!displayed || job) return
  // The checked set spans pages and groups. Keep the original ranking in the ZIP.
  const snapshot = selecting || selected.size ? displayed.hits.filter((hit) => selected.has(hit.cell)) : visible.slice()
  if (snapshot.length) void packSheet(displayed, snapshot)
}
async function packSheet(source: SearchResult, snapshot: SearchHit[]) {
  if (job || source !== displayed) return
  const controller = new AbortController()
  job = controller
  const total = snapshot.length
  paintSelection()
  sheet.disabled = true
  sheet.textContent = t('explore.progress', { n: 0, total })
  applyResults.disabled = true
  try {
    await exportSheet(
      snapshot,
      source.filters,
      (n) => {
        sheet.textContent = t('explore.progress', { n, total })
      },
      controller.signal,
    )
    sound.select()
  } catch {
    if (!controller.signal.aborted && source === displayed)
      setStatus(t('explore.error'), () => {
        reportResult(source)
        void packSheet(source, snapshot)
      })
    controller.abort()
  } finally {
    if (job === controller) {
      job = undefined
      paintSelection()
      applyResults.disabled = false
    }
  }
}

function setPending(result?: SearchResult) {
  pending = result
  applyResults.hidden = !result
  applyResults.disabled = !!job
  if (result) {
    results.inert = false
    setStatus(t('explore.resultsReady'))
  }
}

function readingResults() {
  return (
    detail.open ||
    credits.open ||
    library.open ||
    inspecting ||
    !!job ||
    selecting ||
    !!selected.size ||
    results.contains(document.activeElement) ||
    document.activeElement === applyResults
  )
}

function showCorrection(result?: SearchResult) {
  const correction = result?.correction
  correctionNote.hidden = !correction
  if (!result || !correction) return
  const { query } = result.filters
  correctionNote.querySelector('span')!.textContent = t('explore.corrected', { query: correction })
  literal.textContent = t('explore.literal', { query })
  literal.onclick = () => {
    sound.click()
    literalQuery = query
    // The visitor asked for other results, so nothing on screen needs protecting.
    displayed = undefined
    update()
  }
}

function reportResult({ hits, method, elapsed }: SearchResult) {
  if (method === 'error') setStatus(t('explore.searchError'), () => update())
  else if (method === 'preview') setStatus(t('explore.previewing', { subject: subjectName(hits[0].subject) }))
  else if (method === 'fallback') setStatus(t('explore.limited'), () => update())
  else setStatus(hits.length ? t('explore.matches', { n: hits.length, ms: elapsed }) : t('explore.noMatch'))
}

function apply(result: SearchResult) {
  setPending()
  const previewed = displayed?.method === 'preview' && displayed.filters === result.filters
  displayed = result
  for (const cell of selected) if (!result.hits.some((hit) => hit.cell === cell)) selected.delete(cell)
  group = -1
  page = 0
  const { filters: f, method } = result
  if (method === 'encoder' && unloadModel.hidden) $('#model-info').textContent = t('explore.modelConfigured')
  retrieval.hidden = method === 'error'
  if (method === 'fallback') retrieval.textContent = t('explore.methodFallback')
  else if (method === 'preview') retrieval.textContent = t('explore.methodPreview')
  else if (f.parts) retrieval.textContent = t('explore.methodKit')
  else if (f.similar !== undefined) retrieval.textContent = t('explore.methodSimilar')
  else if (!f.query && !f.subject) retrieval.textContent = t('explore.methodStyle')
  else if (method === 'exact') retrieval.textContent = t('explore.methodExact')
  else if (method === 'encoder') retrieval.textContent = t('explore.methodModel')
  else retrieval.textContent = t('explore.methodVocabulary')
  showCorrection(result)
  display()
  reportResult(result)
  if (!result.hits.length) sound.nothing()
  else if (!previewed) sound.results(result.hits.length)
}

applyResults.onclick = () => {
  if (!pending || job) return
  apply(pending)
  const target = matches.querySelector<HTMLButtonElement>('button') ?? input
  target.focus({ preventScroll: true })
}

function update(delay = 0) {
  const id = ++run
  const match = scene()
  if (!match) useKit = false
  kit.hidden = !match
  kit.setAttribute('aria-pressed', String(useKit))
  kit.textContent = t('explore.kit')
  const f = filters()
  const enabled = active(f)
  clearTimeout(timer)
  search.reset()
  hideTip()
  setPending()
  const requestKey = searchParams(f).toString()
  if (requestKey !== lastRequest) {
    if (lastRequest !== undefined && routeCell !== undefined) clearPreview()
    if (selecting || selected.size) {
      selected.clear()
      selecting = false
      paintSelection()
    }
    lastRequest = requestKey
  }
  const sameSearch = displayed && searchParams(displayed.filters).toString() === requestKey
  if (!sameSearch) showCorrection()
  syncLinks()
  foldCopy()
  clear.hidden = !enabled
  lock.hidden = !subject && similar === undefined
  lock.textContent = `${subject ? subjectName(subject) : t('explore.similar')} ×`
  lock.setAttribute('aria-label', `${t('explore.unpin')} ${subject ?? ''}`)
  samples.hidden = enabled
  if (!enabled) {
    scatter()
    displayed = undefined
    group = -1
    page = 0
    retrieval.hidden = true
    display()
    overviewStatus()
    return
  }
  results.inert = !sameSearch || (!readingResults() && !page && group < 0)
  setStatus(t('explore.searching'))
  const start = performance.now()
  warmSearch(f, literalQuery === f.query)
  timer = window.setTimeout(() => {
    search.run(
      f,
      (hits, method, correction) => {
        if (id !== run) return
        // The subject-only fallback cannot satisfy these retrieval constraints.
        if (method === 'fallback' && (!hits.length || f.style || f.parts || f.similar !== undefined)) method = 'error'
        const hasMatches = displayed?.hits.length && searchParams(displayed.filters).toString() === requestKey
        // A preview only fills an empty wait. It never replaces an answer to the same search.
        if (method === 'preview' && (pending || hasMatches)) return
        const protectedView = hasMatches && (readingResults() || (!results.inert && (page > 0 || group >= 0)))
        if (method === 'error' && (pending || hasMatches)) {
          if (!results.hidden) results.inert = false
          setStatus(t('explore.searchError'), () => update())
          return
        }
        const result = { hits: method === 'error' ? [] : hits, filters: f, method, elapsed: Math.round(performance.now() - start), correction }
        if (pending || protectedView) setPending(result)
        else apply(result)
      },
      { previews: true, literal: literalQuery === f.query },
    )
  }, delay)
}
form.onsubmit = (e) => {
  e.preventDefault()
  input.blur()
  update()
}
input.oninput = (e) => {
  if ((e as InputEvent).isComposing) return
  sound.key()
  similar = undefined
  useKit = !!scene()
  update(75)
}
input.addEventListener('compositionend', () => {
  similar = undefined
  useKit = !!scene()
  update(75)
})
style.onchange = () => {
  sound.click()
  update()
}

const field = $('.field')
const foldButton = $<HTMLButtonElement>('#fold')
const touch = matchMedia('(pointer: coarse)')
function foldCopy() {
  const folded = form.classList.contains('is-folded')
  const query = input.value.trim()
  const label = !folded ? t('hero.fold') : query ? t('hero.unfoldQuery', { query }) : t('hero.unfold')
  foldButton.title = label
  foldButton.setAttribute('aria-label', label)
  foldButton.setAttribute('aria-expanded', String(!folded))
  foldButton.toggleAttribute('data-query', folded && active(filters()))
}
/** Shrink the search field to a magnifier, or bring it back. The search itself goes on. */
function fold(next: boolean) {
  if (form.classList.contains('is-folded') === next) return
  const from = field.getBoundingClientRect().width
  for (const motion of field.getAnimations()) motion.cancel()
  if (next && form.contains(document.activeElement)) foldButton.focus({ preventScroll: true })
  form.classList.toggle('is-folded', next)
  foldCopy()
  if (!reducedMotion) {
    const to = field.getBoundingClientRect().width
    field.animate([{ width: `${from}px` }, { width: `${to}px` }], { duration: 220, easing: 'steps(8)' })
  }
}
foldButton.onclick = () => {
  const open = form.classList.contains('is-folded')
  sound.click()
  fold(!open)
  // A phone's keyboard would cover the results that are waiting.
  if (open && (!touch.matches || !input.value)) input.focus({ preventScroll: true })
}
mode.onchange = () => update()
document.addEventListener('keydown', (e) => {
  if (detail.open || credits.open || library.open || e.isComposing || e.defaultPrevented || e.target instanceof HTMLSelectElement) return
  if (e.key === 'Escape') {
    e.preventDefault()
    if (routeCell !== undefined) return dismiss()
    if (selecting || selected.size) return clearSelection.click()
    reset()
    input.blur()
  }
  if (e.key === '/' && e.target !== input) {
    e.preventDefault()
    fold(false)
    input.focus()
    input.select()
  }
})
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-zoom]')) {
  button.onclick = () => {
    sound.click()
    world?.controls(Number(button.dataset.zoom))
  }
}
const header = $('#expedition header')
new ResizeObserver(() => {
  results.style.setProperty('--results-top', `${Math.ceil(header.getBoundingClientRect().bottom) + 10}px`)
}).observe(header)
new ResizeObserver(() => {
  if (!results.hidden && !results.inert) showPage(true)
}).observe(matches)
function progress(stage: 'places' | 'ready' | 'error') {
  if (stage === 'places') {
    placed = true
    if (world) $('#count').textContent = t('explore.stats', { n: formatInt(world.meta.count) })
  } else {
    loading = false
    mapFailed = stage === 'error'
  }
  if (stage === 'ready') {
    if (selection) drawLocation(selection)
    // Results can arrive before the map knows their regions. Add the region
    // tabs too, without replacing a page in use.
    if (!results.inert && (!readingResults() || detail.open || inspecting) && !page && group < 0) display()
  }
  if (!active(filters())) overviewStatus()
}
/** Fetch what the map still lacks. Also the way to try again. */
function loadMap() {
  loading = true
  mapFailed = false
  if (!active(filters())) overviewStatus()
  void world?.load()
}
world = createWorld($<HTMLCanvasElement>('#world'), $('#places'), $('.land-preview'), { inspect, query: choose, title, hover, progress })
restore()
loadMap()
