import samples from './data/aseprite-tray.json'
import { getLocale, onLocaleChange, t } from './i18n'

type Lesson = 'install' | 'search' | 'insert' | 'batch' | 'keys' | 'swap' | 'update'
const screenshots: Record<Lesson, string> = {
  install: 'target',
  search: 'slime',
  insert: 'farm',
  swap: 'swap',
  update: 'about',
  batch: 'saved',
  keys: 'adventure',
}

export function createExtensionGuide(outro: HTMLElement) {
  const guide = outro.querySelector<HTMLElement>('#ase-guide')!
  const resources = outro.querySelector<HTMLElement>('.outro-box')!
  const $ = <T extends HTMLElement>(sel: string) => guide.querySelector<T>(sel)!
  const manual = $('#ase-manual')
  const maker = $('#ase-maker')
  const screen = $<HTMLImageElement>('.ase-screen')
  const zoom = $<HTMLDialogElement>('.ase-zoom')
  const enlarged = $<HTMLImageElement>('.ase-zoom img')
  const modes = [...guide.querySelectorAll<HTMLButtonElement>('[data-ase-mode]')]
  const lessons = [...guide.querySelectorAll<HTMLButtonElement>('[data-ase-lesson]')]
  const next = $<HTMLButtonElement>('.ase-next')
  const examples = $('.ase-examples')
  const vault = $('.ase-vault')
  const scene = resources.querySelector<HTMLElement>('.vault-scene')!
  const picks = resources.querySelector<HTMLElement>('.vault-picks')!
  const chests = [...picks.querySelectorAll('button')]
  let chest = 1
  function chooseChest(index: number) {
    chest = index
    scene.style.setProperty('--pick', String(index))
    for (const [i, button] of chests.entries()) button.setAttribute('aria-pressed', String(i === index))
  }
  for (const [i, button] of chests.entries()) {
    button.style.setProperty('--pick', String(i))
    button.onclick = () => chooseChest(i)
  }
  picks.onkeydown = (event) => {
    if (event.metaKey || event.altKey || event.ctrlKey) return
    const dir = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    const n = dir ? (chest + dir + chests.length) % chests.length : /^[0123]$/.test(event.key) ? Number(event.key) : -1
    if (n < 0) return
    event.preventDefault()
    chooseChest(n)
    chests[n].focus({ preventScroll: true })
  }
  const requested = new URLSearchParams(location.search).get('lesson')
  let lesson = Math.max(
    0,
    lessons.findIndex((button) => button.dataset.aseLesson === requested),
  )
  const previews = {
    swap: [
      ['target', 'ext.target'],
      ['swap-before', 'ext.before'],
      ['swap', 'ext.swapA'],
      ['swap-next', 'ext.swapB'],
      ['swap-third', 'ext.swapC'],
    ],
    keys: [
      ['dense', 'ext.compact'],
      ['adventure', 'ext.default'],
      ['large', 'ext.large'],
    ],
  } as const
  const picked = { swap: 2, keys: 1 }
  let updateMaker: (() => void) | undefined

  function renderLesson() {
    const key = lessons[lesson].dataset.aseLesson as Lesson
    for (const [i, button] of lessons.entries()) {
      button.setAttribute('aria-pressed', String(lesson === i))
      $(`#ase-${button.dataset.aseLesson}`).hidden = lesson !== i
    }
    const lang = getLocale() === 'en' ? 'en' : 'zh'
    function showShot(name: string, label: string) {
      screen.src = `/aseprite-shots/${lang}-${name}.png`
      screen.alt = `${t('ext.shot')} · ${label}`
      if (zoom.open) {
        enlarged.src = screen.src
        enlarged.alt = screen.alt
      }
    }
    vault.hidden = key !== 'swap'
    examples.replaceChildren()
    examples.onkeydown = null
    examples.hidden = key !== 'swap' && key !== 'keys'
    if (key === 'swap' || key === 'keys') {
      const select = (i: number) => {
        picked[key] = i
        const [name, caption] = previews[key][i]
        showShot(name, t(caption))
        for (const [n, button] of [...examples.children].entries()) button.setAttribute('aria-pressed', String(i === n))
      }
      for (const [i, [, label]] of previews[key].entries()) {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = t(label)
        button.onclick = () => select(i)
        examples.append(button)
      }
      examples.onkeydown = (event) => {
        if (event.ctrlKey || event.metaKey || event.altKey) return
        const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
        const i = step
          ? (picked[key] + step + previews[key].length) % previews[key].length
          : /^[123]$/.test(event.key)
            ? Number(event.key) + (key === 'swap' ? 1 : -1)
            : -1
        if (i < 0) return
        event.preventDefault()
        event.stopPropagation()
        select(i)
        examples.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true })
      }
      select(picked[key])
    } else showShot(screenshots[key], t(`ext.${key}`))
    const following = lessons[lesson + 1]?.dataset.aseLesson as Lesson | undefined
    next.textContent = following ? `${t('ext.next')} · ${t(`ext.${following}`)} →` : `${t('ext.practice')} →`
  }
  function mode(practice: boolean) {
    manual.hidden = practice
    maker.hidden = !practice
    for (const button of modes) button.setAttribute('aria-pressed', String((button.dataset.aseMode === 'make') === practice))
    if (practice) {
      updateMaker ??= createSheetMaker(maker)
      updateMaker()
    } else renderLesson()
  }
  // Keep the chosen chest in view when opening its corresponding native shot.
  resources.querySelector<HTMLAnchorElement>('.outro-ase')!.onclick = (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    lesson = lessons.findIndex((button) => button.dataset.aseLesson === 'swap')
    picked.swap = chest + 1
    mode(false)
  }
  for (const button of modes) button.onclick = () => mode(button.dataset.aseMode === 'make')
  for (const [i, button] of lessons.entries()) {
    button.onclick = () => {
      lesson = i
      renderLesson()
    }
  }
  next.onclick = () => {
    if (lesson + 1 < lessons.length) {
      lessons[lesson + 1].click()
      lessons[lesson].focus()
    } else {
      mode(true)
      modes[1].focus()
    }
  }
  $('.ase-enlarge').onclick = () => {
    enlarged.src = screen.src
    enlarged.alt = screen.alt
    zoom.showModal()
  }
  zoom.onclick = (e) => {
    if (e.target === zoom || e.target === enlarged) zoom.close()
  }
  zoom.onkeydown = (e) => e.stopPropagation()
  onLocaleChange(() => {
    if (!guide.hidden) mode(!maker.hidden)
  })
  return {
    get active() {
      return !guide.hidden
    },
    show(open: boolean) {
      if (open === !guide.hidden) return
      guide.hidden = !open
      resources.hidden = open
      if (open) {
        resources.querySelector<HTMLDialogElement>('#outro-credits')!.close()
        mode(!maker.hidden)
        guide.scrollTop = 0
        guide.focus({ preventScroll: true })
      } else {
        zoom.close()
      }
    },
  }
}

function createSheetMaker(el: HTMLElement) {
  const $ = <T extends HTMLElement>(sel: string) => el.querySelector<T>(sel)!
  const tray = $('.ase-tray')
  const chosen = $('.ase-chosen')
  const kits = el.querySelectorAll<HTMLButtonElement>('[data-kit]')
  const save = $<HTMLButtonElement>('.ase-export')
  const clear = $<HTMLButtonElement>('.ase-count button')
  const status = $<HTMLButtonElement>('.ase-load')
  const preview = $<HTMLCanvasElement>('.ase-sample canvas')
  const image = new Image()
  const selected = new Set<number>()
  let kit = 0
  let active = 0
  const label = (i: number) => `${getLocale() === 'en' ? samples[i].en : samples[i].zh} #${samples[i].id}`
  function draw(canvas: HTMLCanvasElement, i: number, x = 0, y = 0) {
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(x, y, 16, 16)
    ctx.drawImage(image, (i % 6) * 16, Math.floor(i / 6) * 16, 16, 16, x, y, 16, 16)
  }
  function inspect(i: number) {
    active = i
    draw(preview, i)
    $('.ase-sample h3').textContent = label(i)
    const one = $<HTMLAnchorElement>('.ase-one')
    one.href = preview.toDataURL()
    one.download = `pixel-atlas-${samples[i].id}.png`
    $<HTMLAnchorElement>('.ase-more').href = `${t('outro.guide.explorePath')}?cell=${samples[i].cell}`
  }
  const makeTile = (i: number) => {
    const button = document.createElement('button')
    button.type = 'button'
    const icon = document.createElement('canvas')
    icon.width = icon.height = 16
    button.append(icon)
    button.title = label(i)
    button.setAttribute('aria-label', label(i))
    draw(icon, i)
    button.onfocus = button.onpointerenter = () => inspect(i)
    return button
  }
  const tiles = Array.from({ length: 24 }, (_, slot) => {
    const button = document.createElement('button')
    const icon = document.createElement('canvas')
    icon.width = icon.height = 16
    button.type = 'button'
    button.append(icon)
    tray.append(button)
    const index = () => kit * 24 + slot
    button.onfocus = button.onpointerenter = () => inspect(index())
    button.onclick = () => {
      const i = index()
      inspect(i)
      if (selected.has(i)) selected.delete(i)
      else if (selected.size < 24) selected.add(i)
      renderPicks()
    }
    return button
  })
  function renderPicks() {
    for (const [slot, button] of tiles.entries()) {
      const picked = selected.has(kit * 24 + slot)
      button.setAttribute('aria-pressed', String(picked))
      button.disabled = !picked && selected.size === 24
    }
    $('.ase-count span').textContent = t('ext.picks', { n: selected.size })
    chosen.replaceChildren()
    for (const i of selected) {
      const button = makeTile(i)
      button.onclick = () => {
        const pos = [...selected].indexOf(i)
        selected.delete(i)
        renderPicks()
        const focus = chosen.children[Math.min(pos, selected.size - 1)] as HTMLButtonElement | undefined
        ;(focus ?? tiles[0]).focus({ preventScroll: true })
      }
      chosen.append(button)
    }
    clear.disabled = save.disabled = !selected.size
  }
  function render() {
    if (!image.naturalWidth) return
    for (const button of kits) button.setAttribute('aria-pressed', String(Number(button.dataset.kit) === kit))
    for (const [slot, button] of tiles.entries()) {
      const i = kit * 24 + slot
      button.title = label(i)
      button.setAttribute('aria-label', label(i))
      draw(button.querySelector('canvas')!, i)
    }
    renderPicks()
    inspect(active)
  }
  for (const button of kits)
    button.onclick = () => {
      kit = Number(button.dataset.kit)
      active = kit * 24
      render()
    }
  clear.onclick = () => {
    selected.clear()
    renderPicks()
  }
  save.onclick = () => {
    if (!selected.size) return
    const columns = Math.min(6, selected.size)
    const sheet = document.createElement('canvas')
    sheet.width = columns * 16
    sheet.height = Math.ceil(selected.size / columns) * 16
    for (const [n, i] of [...selected].entries()) draw(sheet, i, (n % columns) * 16, Math.floor(n / columns) * 16)
    const link = document.createElement('a')
    link.download = `pixel-atlas-${selected.size}-sprites.png`
    link.href = sheet.toDataURL()
    link.click()
  }
  image.onload = () => {
    status.hidden = true
    $('.ase-body').hidden = false
    render()
  }
  image.onerror = () => {
    status.disabled = false
    status.dataset.i18n = 'ext.retry'
    status.textContent = t('ext.retry')
  }
  status.onclick = () => {
    status.disabled = true
    status.textContent = t('ext.wait')
    image.src = '/aseprite-shots/tray.png'
  }
  image.src = '/aseprite-shots/tray.png'
  return render
}
