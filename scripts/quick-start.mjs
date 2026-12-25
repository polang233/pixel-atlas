// Start the downloads of an exact search once the HTML has arrived, before the page's own code has loaded.
//
// The built explore pages carry every subject name and alias as a short hash next to the number of its
// pack (see build-quick.mjs). A hash can match by chance, which only downloads a pack nobody asks for:
// src/semantic/early.ts takes over a download when the page requests that very file, and the results
// are chosen by the page as before.
import subjectNames from '../src/i18n/messages/subjects.zh-CN.json' with { type: 'json' }
import { subjectTerms } from '../src/search-zh.ts'
import { normalizeTerm } from '../src/semantic/engine/query.ts'

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'
const GROUP = 8
// 12 bits of a hash select the bucket. An entry is three digits: 8 more bits, then 10 for the pack.
const BUCKETS = 4096
const MAX_GROUPS = 1024
const MAX_LENGTH = 64 * 1024

/** FNV-1a. Runs in the build and, as source text, in the page. */
function hashTerm(term) {
  let hash = 0x811c9dc5
  for (let i = 0; i < term.length; i++) hash = Math.imul(hash ^ term.charCodeAt(i), 0x01000193)
  return (hash ^ (hash >>> 15)) >>> 0
}

function packTerms() {
  const names = Object.keys(subjectNames).sort()
  if (names.length > MAX_GROUPS * GROUP) throw new Error('Too many subjects for the quick start')
  // Resolve names as findSubject() in src/semantic/quick.ts does: the first of two equal names, then the aliases.
  const groups = new Map()
  for (const [i, name] of names.entries()) {
    const term = normalizeTerm(name)
    if (!groups.has(term)) groups.set(term, Math.floor(i / GROUP))
  }
  const aliases = new Map(subjectTerms.map(([alias, subject]) => [normalizeTerm(alias), groups.get(normalizeTerm(subject))]))
  for (const [alias, group] of aliases) if (group !== undefined && !groups.has(alias)) groups.set(alias, group)

  const buckets = Array.from({ length: BUCKETS }, () => new Set())
  for (const [term, group] of groups) {
    const hash = hashTerm(term)
    const entry = (hash & 255) * MAX_GROUPS + group
    buckets[hash >>> 20].add(DIGITS[entry >> 12] + DIGITS[(entry >> 6) & 63] + DIGITS[entry & 63])
  }
  const packed = buckets.map((entries) => [...entries].join('')).join('.')
  if (packed.length > MAX_LENGTH) throw new Error(`The quick start terms take ${packed.length} bytes`)
  return packed
}

/**
 * Runs in the page as source text, so it may only use its parameters. The query is hashed and never
 * becomes part of a URL. It waits for the end of the document, where the terms are, but not for styles.
 */
function startQuick(normalize, hash, digits, base) {
  const params = new URLSearchParams(location.search)
  if (['style', 'subject', 'similar', 'kit'].some((name) => params.get(name)) || params.get('mode') === 'explore') return
  const term = normalize((params.get('q') ?? '').trim().slice(0, 180))
  if (!term) return
  const value = hash(term)
  const started = {}
  const begin = (url, init) => {
    const stop = new AbortController()
    const response = fetch(url, { ...init, signal: stop.signal })
    response.catch(() => {})
    started[url] = { response, stop }
  }
  document.addEventListener(
    'readystatechange',
    () => {
      const entries = document.getElementById('quick-terms')?.textContent.split('.')[value >>> 20] ?? ''
      for (let i = 0; i < entries.length; i += 3) {
        const entry = [...entries.slice(i, i + 3)].reduce((sum, digit) => sum * 64 + digits.indexOf(digit), 0)
        if (entry >> 10 !== (value & 255)) continue
        const pack = `${base}/${entry & 1023}`
        begin(`${pack}.json`)
        begin(`${pack}.webp`, { mode: 'cors', credentials: 'omit' })
      }
      window.quickStart = started
    },
    { once: true },
  )
}

/** Add the quick start to a built explore page. Without precomputed results the page stays as it is. */
export function injectQuickStart(html, base) {
  if (!base) return html
  const code = `(${startQuick})(${normalizeTerm},${hashTerm},${JSON.stringify(DIGITS)},${JSON.stringify(base)})`
  if (/<\/script|<!--/i.test(code)) throw new Error('The quick start would end its own script element')
  // The code goes ahead of the style sheets, which would hold it up. The terms come last, behind all that the first paint needs.
  const title = '</title>'
  const head = html.indexOf(title) + title.length
  const end = html.lastIndexOf('</body>')
  if (head < title.length || end < head) throw new Error('Unexpected explore page')
  const terms = `<script type="text/plain" id="quick-terms">${packTerms()}</script>`
  return `${html.slice(0, head)}<script>${code}</script>${html.slice(head, end)}${terms}${html.slice(end)}`
}
