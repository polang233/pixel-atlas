import sharp from 'sharp'
import { translateQuery } from '../src/search-zh.ts'

function subjectScore(name, words, pass) {
  const terms = name.split(/[\s-]+/)
  const phrase = words.join(' ')
  const matches = words.every((word) => {
    if (pass === 0) {
      const forms = [word, `${word}s`, `${word}es`, word.replace(/s$/, '')]
      return terms.some((term) => forms.includes(term))
    }
    return terms.some((term) => term.startsWith(word) || (word.length > 3 && term.includes(word)))
  })
  if (!matches) return null
  const relevance = name === phrase ? 1000 : terms.at(-1) === words.at(-1) ? 200 : 50
  return relevance - terms.length * 6
}

function matchesColor(color, red, green, blue) {
  const [r, g, b] = [red / 255, green / 255, blue / 255]
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const delta = max - min
  const lightness = (max + min) / 2
  if (lightness < color.l[0] || lightness > color.l[1]) return false
  const saturation = delta < 1e-6 ? 0 : delta / (1 - Math.abs(2 * lightness - 1))
  if (color.grey) return saturation < 0.14
  if (saturation < 0.18) return false
  const sector = max === r ? (g - b) / delta : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4
  const hue = (sector * 60 + 360) % 360
  const [start, end] = color.h
  return start <= end ? hue >= start && hue <= end : hue >= start || hue <= end
}

export async function legacySearch(atlas, query, limit) {
  const { english, color } = translateQuery(query.toLowerCase())
  const words = english.split(/\s+/).filter(Boolean)
  if (!words.length) return []

  const { subjects, offsets, count } = await atlas.subjects()
  let ranked = []
  for (let pass = 0; pass < 2 && !ranked.length; pass++) {
    ranked = subjects.flatMap(([subject, size], index) => {
      const score = subjectScore(subject, words, pass)
      return score === null ? [] : [{ subject, size, index, score }]
    })
  }
  if (!ranked.length) return []
  ranked.sort((a, b) => b.score - a.score || b.size - a.size)

  const [meta, cells, overview] = await Promise.all([
    atlas.meta(),
    atlas.assets.read('cells.bin'),
    color && atlas.assets.read('overview.png').then((image) => sharp(image).toColourspace('srgb').ensureAlpha().raw().toBuffer({ resolveWithObject: true })),
  ])
  if (cells.length !== count * 4) throw new Error('Invalid legacy cell index size')
  if (overview && (overview.info.width !== meta.side || overview.info.height !== meta.side)) {
    throw new Error('Invalid overview dimensions')
  }
  const hits = []
  for (const { index, subject, score } of ranked.slice(0, 60)) {
    for (let row = offsets[index]; row < offsets[index + 1]; row++) {
      const cell = cells.readUInt32LE(row * 4)
      if (cell >= meta.side ** 2) throw new Error('Legacy cell index contains an out-of-range cell')
      if (overview) {
        const { data } = overview
        const pixel = cell * 4
        if (!matchesColor(color, data[pixel], data[pixel + 1], data[pixel + 2])) continue
      }
      hits.push({ cell, subject, score })
      if (hits.length === limit) return hits
    }
  }
  return hits
}
