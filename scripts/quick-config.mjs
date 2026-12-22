// Bind previews to the atlas at build time. The first search must not wait on the atlas CDN.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export function quickConfig(base = '') {
  let side = ''
  if (base) {
    const read = (file) => JSON.parse(readFileSync(resolve('public/atlas', file), 'utf8'))
    const { generation, subjects } = read('semantic/search/manifest.json')
    if (!/^v1-[a-f0-9]{12}$/.test(generation) || base !== `/quick/${generation}`) throw new Error(`VITE_QUICK_BASE must match /quick/${generation}`)
    const meta = read('meta.json')
    if (!Number.isSafeInteger(meta.side) || meta.side <= 0) throw new Error('Invalid atlas side')
    side = String(meta.side)
    const names = Object.keys(JSON.parse(readFileSync('src/i18n/messages/subjects.zh-CN.json', 'utf8'))).sort()
    if (names.length !== subjects.length || names.some((name, i) => subjects[i] !== name))
      throw new Error('Quick subject order differs from the browser vocabulary')
    const files = new Set(
      readdirSync(resolve('public/quick', generation), { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => entry.name),
    )
    for (let group = 0; group < Math.ceil(subjects.length / 8); group++) {
      for (const suffix of ['.json', '.webp', '-more.webp']) {
        const name = `${group}${suffix}`
        if (!files.has(name)) throw new Error(`Missing ${base}/${name}`)
      }
    }
  }
  return {
    'import.meta.env.VITE_QUICK_BASE': JSON.stringify(base),
    'import.meta.env.VITE_QUICK_SIDE': JSON.stringify(side),
  }
}
