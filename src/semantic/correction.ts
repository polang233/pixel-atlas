import terms from '../../pipeline/retrieval/terms.json' with { type: 'json' }
import { styles, suggestions } from '../i18n/messages/explore'
import { normalizeTerm } from './engine/query'
import { correctEnglish } from './engine/spelling'
import { findSubject, warmQuick } from './quick'
import type { Filters } from './search'

// correctEnglish() knows the subjects, colours and everyday words. The search index also understands these.
function readTerms() {
  const labels = [...styles, ...suggestions].map(([, , en]) => en)
  const phrases = [...Object.entries(terms.aliases).flat(), ...terms.phrases, ...labels].map(normalizeTerm)
  return { phrases: new Set(phrases), words: new Set(phrases.flatMap((phrase) => phrase.split(' ')).filter((word) => word.length > 2)) }
}
let known: ReturnType<typeof readTerms> | undefined

/**
 * The spelling to search for instead, or undefined to keep the visitor's own.
 * Subjects, their aliases and terms of the index stay as typed. correctEnglish() leaves other scripts alone.
 */
export function correctQuery(query: string): string | undefined {
  const corrected = correctEnglish(query)
  if (!corrected || findSubject(query) >= 0) return undefined
  known ??= readTerms()
  const { phrases, words } = known
  const source = normalizeTerm(query)
  const target = normalizeTerm(corrected)
  if (source === target || phrases.has(source)) return undefined
  // A known word may be joined with its neighbour, as in "light house", but not respelled.
  const kept = target.split(' ')
  if (source.split(' ').some((word) => words.has(word) && !kept.some((other) => other.includes(word)))) return undefined
  return corrected
}

/** Start the downloads of an exact search, as run() will spell it, while its input is still being debounced. */
export function warmSearch(filters: Filters, literal = false) {
  const correction = literal ? undefined : correctQuery(filters.query)
  warmQuick(correction ? { ...filters, query: correction } : filters)
}
