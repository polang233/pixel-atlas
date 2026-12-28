// Run with Node 24 to refresh the checked-in README badges from public counters.
import { mkdir, writeFile } from 'node:fs/promises'

const dir = new URL('../docs/badges/', import.meta.url)
async function count(url, field) {
  const headers = new URL(url).origin === 'https://api.github.com' && process.env.GH_TOKEN ? { Authorization: `Bearer ${process.env.GH_TOKEN}` } : {}
  const response = await fetch(url, { headers, redirect: 'error', signal: AbortSignal.timeout(25000) })
  if (!response.ok) throw new Error(`HTTP ${response.status} reading ${url}`)
  const value = (await response.json())[field]
  if (!Number.isSafeInteger(value) || value < 0) throw new Error(`Missing or invalid ${field} from ${url}`)
  return value
}

// Hugging Face's default downloads field covers only the last 30 days.
const [stars, model, dataset] = await Promise.all([
  count('https://api.github.com/repos/polang233/pixel-atlas', 'stargazers_count'),
  count('https://huggingface.co/api/models/polang233/pixel-atlas-v3?expand[]=downloadsAllTime', 'downloadsAllTime'),
  count('https://huggingface.co/api/datasets/polang233/pixel-atlas-bilingual?expand[]=downloadsAllTime', 'downloadsAllTime'),
])

const stats = [
  ['stars', 'Stars', stars, '#ffcc48', 57, 'GitHub stars'],
  ['downloads', 'HF downloads', model + dataset, '#2874ad', 92, 'All-time downloads of the V3 model and bilingual dataset combined'],
  ['sprites', 'Sprites', 1409404, '#238459', 52, 'Pixel art sprites'],
  ['subjects', 'Subjects', 6194, '#6264ad', 61, 'Bilingual subjects'],
]

function badge(label, number, color, left, description) {
  const value = number.toLocaleString('en-US')
  const width = left + 14 + value.length * 7
  const title = `${description}: ${value}`
  const isStar = label === 'Stars'
  const icon = isStar ? '<path fill="#ffcc48" d="M12 3.4l2.1 4.2 4.7.7-3.4 3.3.8 4.7-4.2-2.2-4.2 2.2.8-4.7-3.4-3.3 4.7-.7Z"/>' : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="${title}">
  <title>${title}</title>
  <clipPath id="edge"><rect width="${width}" height="20" rx="3"/></clipPath>
  <g clip-path="url(#edge)">
    <rect width="${width}" height="20" fill="#555"/>
    <rect x="${left}" width="${width - left}" height="20" fill="${color}"/>
  </g>
${icon ? `  ${icon}\n` : ''}  <g text-anchor="middle" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11">
    <text fill="#fff" x="${(left + (isStar ? 16 : 0)) / 2}" y="14">${label}</text>
    <text fill="${isStar ? '#302200' : '#fff'}" x="${(width + left) / 2}" y="14">${value}</text>
  </g>
</svg>
`
}

await mkdir(dir, { recursive: true })
for (const [key, ...spec] of stats) {
  await writeFile(new URL(`${key}.svg`, dir), badge(...spec))
  console.log(key, spec[1])
}
