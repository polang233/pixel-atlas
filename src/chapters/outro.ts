/**
 * 08 · Sprite resources and developer tools.
 */
import gsap from 'gsap'
import { sound } from '../audio'
import { onLocaleChange, t } from '../i18n'
import type { Sprite } from '../sprites'
import type { Chapter } from '../types'
import { reducedMotion } from '../types'

export function createOutro(el: HTMLElement, sprites: Sprite[], toSearch: (query?: string) => Promise<void>): Chapter {
  const rain = el.querySelector<HTMLElement>('.outro-rain')!
  let tweens: gsap.core.Tween[] = []

  el.querySelectorAll('.outro-search, [data-outro-search]').forEach((button) => {
    button.addEventListener('click', () => {
      sound.click()
      void toSearch()
    })
  })
  el.querySelector('[data-outro-example]')!.addEventListener('click', () => {
    sound.click()
    void toSearch(t('outro.one.query'))
  })
  for (const link of el.querySelectorAll('[data-outro-kit]')) {
    link.addEventListener('click', () => sound.click())
  }
  el.querySelector('[data-outro-batch]')!.addEventListener('click', () => {
    sound.click()
    void toSearch(t('outro.batch.query'))
  })

  el.querySelectorAll('.outro-card').forEach((card, i) => {
    card.addEventListener('pointerenter', () => sound.tick(1200 + i * 220, 0.02))
  })

  const credits = el.querySelector<HTMLDialogElement>('#outro-credits')!
  el.querySelector<HTMLButtonElement>('.outro-rights button')!.onclick = () => credits.showModal()
  credits.onkeydown = (event) => event.stopPropagation()
  credits.onclick = (event) => {
    if (event.target !== credits) return
    const box = credits.getBoundingClientRect()
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) credits.close()
  }

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const well = el.querySelector<HTMLButtonElement>('.outro-sprite')!
  const one = well.querySelector('img')!
  let oneIndex = (Math.random() * sprites.length) | 0
  one.src = sprites[oneIndex].url
  let squash: Animation | null = null
  well.addEventListener('click', () => {
    oneIndex = (oneIndex + 1 + ((Math.random() * (sprites.length - 1)) | 0)) % sprites.length
    one.src = sprites[oneIndex].url
    squash?.cancel()
    if (!motion.matches) squash = one.animate([{ transform: 'scale(1.15, 0.85)' }, { transform: 'scale(1)' }], { duration: 120, easing: 'steps(2)' })
    sound.click()
  })

  const batch = el.querySelector<HTMLElement>('.is-batch')!
  const sheet = el.querySelector<HTMLElement>('.outro-sheet')!
  const tiles = Array.from({ length: 16 }, () => {
    const img = document.createElement('img')
    img.alt = ''
    img.width = img.height = 32
    sheet.append(img)
    return img
  })
  const shuffleSheet = () => {
    tiles.forEach((img) => {
      img.src = sprites[(Math.random() * sprites.length) | 0].url
    })
  }
  shuffleSheet()
  let active = false
  let hovering = false
  let sheetTimer = 0
  const stopSheet = () => {
    window.clearInterval(sheetTimer)
    sheetTimer = 0
  }
  const updateSheet = () => {
    const engaged = hovering || batch.contains(document.activeElement)
    if (!active || document.hidden || motion.matches || !engaged) stopSheet()
    else if (!sheetTimer) sheetTimer = window.setInterval(shuffleSheet, 600)
  }
  batch.addEventListener('pointerenter', (event) => {
    hovering = event.pointerType !== 'touch'
    updateSheet()
  })
  batch.addEventListener('pointerleave', () => {
    hovering = false
    updateSheet()
  })
  batch.addEventListener('focusin', updateSheet)
  batch.addEventListener('focusout', () => queueMicrotask(updateSheet))
  document.addEventListener('visibilitychange', updateSheet)
  motion.addEventListener('change', () => {
    if (motion.matches) squash?.cancel()
    updateSheet()
  })

  const snippet = el.querySelector<HTMLElement>('#outro-snippet')!
  function copyFeedback(label: HTMLElement) {
    let timer = 0
    let job = 0
    let state: 'outro.copied' | 'outro.copyFailed' | null = null
    function render() {
      label.textContent = state ? t(state) : ''
      label.classList.toggle('is-visible', state !== null)
    }
    function reset() {
      job++
      clearTimeout(timer)
      state = null
      render()
    }
    onLocaleChange(render)
    return {
      reset,
      async copy(code: HTMLElement) {
        reset()
        const id = job
        try {
          await navigator.clipboard.writeText(code.textContent!.trim())
          if (id !== job) return
          state = 'outro.copied'
          sound.select()
        } catch {
          if (id !== job) return
          state = 'outro.copyFailed'
        }
        render()
        timer = window.setTimeout(reset, 1600)
      },
    }
  }
  const copy = copyFeedback(el.querySelector<HTMLElement>('.outro-actions .outro-copied')!)
  el.querySelector('.outro-actions button')!.addEventListener('click', () => copy.copy(snippet))

  const snippets = {
    python: snippet.textContent!,
    zip: `import json, numpy as np
tokens = np.load("tokens.npy", "r")
palette = np.load("palette.npy")
with open("captions.json", "rb") as f:
    captions = json.load(f)`,
  }
  const formats = el.querySelectorAll<HTMLButtonElement>('[data-outro-format]')
  formats.forEach((button) => {
    button.addEventListener('click', () => {
      const format = button.dataset.outroFormat
      if (format !== 'python' && format !== 'zip') return
      snippet.textContent = snippets[format]
      formats.forEach((other) => {
        other.setAttribute('aria-pressed', String(other === button))
      })
      copy.reset()
      sound.click()
    })
  })

  const guide = copyFeedback(el.querySelector<HTMLElement>('.outro-guide-copied')!)
  const tabs = el.querySelectorAll<HTMLButtonElement>('[data-guide]')
  const panels = el.querySelectorAll<HTMLElement>('[data-guide-panel]')
  for (const tab of tabs) {
    const panel = el.querySelector<HTMLElement>(`[data-guide-panel="${tab.dataset.guide}"]`)!
    panel.id = `outro-guide-${tab.dataset.guide}`
    tab.setAttribute('aria-controls', panel.id)
    tab.addEventListener('click', () => {
      guide.reset()
      for (const item of tabs) item.setAttribute('aria-pressed', String(tab === item))
      for (const panel of panels) panel.hidden = panel.dataset.guidePanel !== tab.dataset.guide
      sound.click()
    })
  }
  for (const button of el.querySelectorAll<HTMLButtonElement>('[data-copy-command]')) {
    button.addEventListener('click', () => guide.copy(button.parentElement!.querySelector('code')!))
  }

  function start() {
    active = true
    updateSheet()
    rain.replaceChildren()
    tweens.forEach((t) => {
      t.kill()
    })
    tweens = []
    const n = window.innerWidth < 700 ? 16 : 32
    for (let i = 0; i < n; i++) {
      const s = sprites[(Math.random() * sprites.length) | 0]
      const img = document.createElement('img')
      img.src = s.url
      img.alt = ''
      img.style.left = `${Math.random() * 100}%`
      rain.append(img)
      if (reducedMotion) {
        img.style.top = `${Math.random() * 100}%`
        continue
      }
      tweens.push(
        gsap.fromTo(
          img,
          { y: -80 - Math.random() * window.innerHeight },
          { y: window.innerHeight + 80, duration: 6 + Math.random() * 6, ease: 'steps(40)', repeat: -1, delay: -Math.random() * 6 },
        ),
      )
    }
  }

  return {
    id: 'outro',
    num: '08',
    title: () => t('outro.title'),
    color: '#f4ecd8',
    transition: 'dither',
    ambience: 'outro',
    el,
    enter: start,
    leave() {
      active = false
      credits.close()
      copy.reset()
      guide.reset()
      hovering = false
      stopSheet()
      squash?.cancel()
      tweens.forEach((t) => {
        t.kill()
      })
      tweens = []
    },
  }
}
