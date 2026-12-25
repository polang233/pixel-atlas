import subjectNames from '../i18n/messages/subjects.zh-CN.json' with { type: 'json' }
import { subjectTerms, translateQuery } from '../search-zh'
import { earlyFetch } from './early'
import { normalizeTerm } from './engine/query'
import type { SearchHit } from './engine/search'
import { steadyFetch } from './engine/transfer'
import type { Filters } from './search'
import { preloadSheet } from './thumbnails'

// Precomputed exact searches. Subjects share a pack in manifest order:
//   <group>.json       number[][], the ranked cells of each subject
//   <group>.webp       the first 12 sprites of each subject, 12 per row
//   <group>-more.webp  the remaining 84
// The build supplies the cells along one side of the atlas, so checking a pack needs no other download.
// Without a valid side the packs are not used.
const side: string = import.meta.env.VITE_QUICK_SIDE?.trim() ?? ''
const CELL_COUNT = /^[1-9]\d{0,4}$/.test(side) ? Number(side) ** 2 : 0
const base: string | undefined = (CELL_COUNT && import.meta.env.VITE_QUICK_BASE?.trim().replace(/\/+$/, '')) || undefined
const GROUP = 8
const LEAD = 12
const LIMIT = 96
const MAX_GROUPS = 64

function readSubjects() {
  const names = Object.keys(subjectNames).sort()
  const normalized = new Map<string, number>()
  for (const [i, name] of names.entries()) {
    const key = normalizeTerm(name)
    // Like the engine, the first of two equal names wins.
    if (!normalized.has(key)) normalized.set(key, i)
  }
  return {
    names,
    literal: new Map(names.map((name, i) => [name, i])),
    normalized,
    aliases: new Map(subjectTerms.map(([alias, subject]) => [normalizeTerm(alias), normalizeTerm(subject)])),
  }
}
let subjects: ReturnType<typeof readSubjects> | undefined

/** The manifest index of a subject or one of its aliases, or -1. Resolves names as exactSubject() does. */
export function findSubject(text: string): number {
  const key = normalizeTerm(text)
  if (!key) return -1
  subjects ??= readSubjects()
  const { literal, normalized, aliases } = subjects
  return literal.get(text.trim()) ?? normalized.get(key) ?? normalized.get(aliases.get(key) ?? '') ?? -1
}

/** The subject whose pack answers this search completely, or -1. */
export function quickSubject({ query, subject, style, similar, parts, explore }: Filters): number {
  if (!base || explore || style || similar !== undefined || parts?.length) return -1
  if (!subject) return findSubject(query)
  const pinned = findSubject(subject)
  return !query.trim() || findSubject(query) === pinned ? pinned : -1
}

// These words can move the main noun away from the end of a phrase.
const LINKS = new Set('and at behind beside by for from holding in inside into like near no not of on or over riding to under wearing with without'.split(' '))

/** The main noun of a longer description, to show while the full search runs, or -1. */
export function relatedSubject({ query, subject, style, similar, parts, explore }: Filters): number {
  if (!base || explore || style || subject || similar !== undefined || parts?.length) return -1
  const words = normalizeTerm(translateQuery(query).english).split(' ')
  if (words.some((word) => LINKS.has(word))) return -1
  for (let i = 0; i < words.length; i++) {
    const found = findSubject(words.slice(i).join(' '))
    if (found >= 0) return found
  }
  return -1
}

/** Ranks address the sprites by position, so a damaged pack is refused whole and never repaired. */
function validGroup(rows: unknown): rows is number[][] {
  if (!Array.isArray(rows) || rows.length > GROUP) return false
  // A cell has one subject, so it cannot repeat within a subject or across the group.
  const seen = new Set<number>()
  return rows.every(
    (cells) =>
      Array.isArray(cells) &&
      cells.length <= LIMIT &&
      cells.every((cell) => Number.isInteger(cell) && cell >= 0 && cell < CELL_COUNT && !seen.has(cell) && !!seen.add(cell)),
  )
}

const groups = new Map<number, Promise<number[][] | undefined>>()

async function readGroup(group: number): Promise<number[][] | undefined> {
  try {
    const response = await steadyFetch((init) => earlyFetch(`${base}/${group}.json`, init), {}, { answer: 8000, silence: 8000 })
    if (!response.ok) return undefined
    const rows: unknown = await response.json()
    return validGroup(rows) ? rows : undefined
  } catch {
    return undefined
  }
}

function loadGroup(group: number) {
  const known = groups.get(group)
  if (known) return known
  const job = readGroup(group)
  groups.set(group, job)
  // A failed download may succeed next time.
  void job.then((rows) => {
    if (!rows && groups.get(group) === job) groups.delete(group)
  })
  if (groups.size > MAX_GROUPS) groups.delete(groups.keys().next().value!)
  return job
}

/** Ranked hits of a subject, identical to the engine's. Undefined when its pack is unavailable. */
export async function quickHits(id: number): Promise<SearchHit[] | undefined> {
  const group = Math.floor(id / GROUP)
  const slot = id % GROUP
  const lead = `${base}/${group}.webp`
  const more = `${base}/${group}-more.webp`
  preloadSheet(lead)
  const cells = (await loadGroup(group))?.[slot]
  if (!cells?.length) return undefined
  subjects ??= readSubjects()
  const subject = subjects.names[id]
  return cells.map((cell, rank) => ({
    cell,
    subject,
    score: 0,
    locator: rank < LEAD ? { url: lead, row: slot * LEAD + rank } : { url: more, row: slot * (LIMIT - LEAD) + rank - LEAD },
  }))
}

/** Start the downloads of an exact search before it runs. The next one drops a sheet that nothing has drawn. */
export function warmQuick(filters: Filters) {
  const id = quickSubject(filters)
  if (id >= 0) void quickHits(id)
}
