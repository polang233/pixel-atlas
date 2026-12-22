import { type CellInfo, spriteCanvas } from '../atlas'
import { sound } from '../audio'
import { t } from '../i18n'

const key = 'pixel-atlas.favorites.v1'

export function bindFavorites(open: (cell: number) => void, subjectName: (name: string) => string) {
  const library = document.querySelector<HTMLDialogElement>('#library')!
  const items = document.querySelector<HTMLElement>('#saved-items')!
  const saved = document.querySelector<HTMLButtonElement>('#saved')!
  const more = document.querySelector<HTMLButtonElement>('#more-saved')!
  const favorite = document.querySelector<HTMLButtonElement>('#favorite')!
  const sprites = new Map<number, string>()
  let current: CellInfo | undefined
  let temporary = false

  function read() {
    if (temporary) return
    try {
      const rows: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
      sprites.clear()
      if (Array.isArray(rows))
        for (const row of rows) {
          if (Array.isArray(row) && Number.isSafeInteger(row[0]) && row[0] >= 0 && typeof row[1] === 'string') sprites.set(row[0], row[1])
        }
    } catch {
      temporary = true
    }
  }

  function refresh() {
    saved.textContent = sprites.size ? '★' : '☆'
    const pinned = !!current && sprites.has(current.cell)
    favorite.setAttribute('aria-pressed', String(pinned))
    favorite.textContent = pinned ? t('explore.unfavorite') : t('explore.favorite')
  }

  favorite.onclick = () => {
    if (!current) return
    read()
    if (sprites.delete(current.cell)) sound.click()
    else {
      sprites.set(current.cell, current.subject)
      sound.sparkle()
    }
    if (!temporary) {
      try {
        localStorage.setItem(key, JSON.stringify([...sprites]))
      } catch {
        temporary = true
      }
    }
    refresh()
    document.querySelector('#detail-status')!.textContent = temporary ? t('explore.sessionOnly') : ''
  }

  saved.onclick = () => {
    read()
    refresh()
    items.replaceChildren()
    const rows = [...sprites].reverse()
    document.querySelector('#library-status')!.textContent = sprites.size ? t('explore.savedCount', { n: sprites.size }) : t('explore.emptySaved')
    const append = () => {
      for (const [cell, name] of rows.splice(0, 12)) {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = subjectName(name)
        button.setAttribute('aria-label', `${subjectName(name)} · ${cell}`)
        button.onclick = () => {
          library.close()
          open(cell)
        }
        items.append(button)
        void spriteCanvas(cell)
          .then((image) => {
            if (image) button.replaceChildren(image)
          })
          .catch(() => {
            // The subject remains a usable link if the tile is offline.
          })
      }
      more.hidden = !rows.length
    }
    more.onclick = append
    append()
    library.showModal()
    library.scrollTop = 0
  }

  read()
  refresh()
  return (info: CellInfo) => {
    current = info
    read()
    refresh()
  }
}
