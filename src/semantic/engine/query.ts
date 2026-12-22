export const DIMENSION = 256

export interface WordMetadata {
  words: string[]
  aliases: Record<string, string>
  styles: Record<string, number>
}

export interface Vocabulary {
  words: Map<string, number>
  aliases: Map<string, string>
  styles: Map<string, number>
  maxAliasLength: number
  maxPhraseWords: number
  vectors: Int8Array
}

export function normalizeTerm(term: string): string {
  return term
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export function exactSubject(subjects: string[], text: string, aliases?: ReadonlyMap<string, string>): number {
  const source = normalizeTerm(text)
  if (!source) return -1
  const literal = subjects.indexOf(text.trim())
  if (literal >= 0) return literal
  const normalized = subjects.findIndex((subject) => normalizeTerm(subject) === source)
  if (normalized >= 0) return normalized
  const alias = aliases?.get(source)
  return alias ? subjects.findIndex((subject) => normalizeTerm(subject) === alias) : -1
}

export function unit(vector: Float32Array): Float32Array {
  let squares = 0
  for (const value of vector) squares += value * value
  if (!Number.isFinite(squares) || squares <= 0) throw new Error('Expected a finite, nonzero query vector')
  const norm = Math.sqrt(squares)
  return Float32Array.from(vector, (value) => value / norm)
}

export function makeVocabulary(metadata: WordMetadata, buffer: ArrayBuffer): Vocabulary {
  const styles = new Map(Object.entries(metadata.styles))
  if (buffer.byteLength !== (metadata.words.length + styles.size) * DIMENSION) {
    throw new Error('Invalid vocabulary vector file')
  }
  const aliases = new Map(Object.entries(metadata.aliases))
  const words = new Map(metadata.words.map((term, i) => [term, i]))
  return {
    words,
    aliases,
    styles,
    vectors: new Int8Array(buffer),
    maxAliasLength: Math.max(0, ...[...aliases.keys()].map((term) => term.length)),
    maxPhraseWords: Math.max(1, ...[...words.keys(), ...aliases.keys()].map((term) => term.split(' ').length)),
  }
}

export function wordVector(vocabulary: Vocabulary, row: number): Float32Array {
  const start = row * DIMENSION
  return unit(Float32Array.from(vocabulary.vectors.subarray(start, start + DIMENSION)))
}

const HAN = /\p{Script=Han}/u

function translate(text: string, vocabulary: Vocabulary): string {
  const source = normalizeTerm(text)
  // Mixed-script names can start with a number or a Latin abbreviation.
  if (HAN.test(source) && vocabulary.aliases.has(source)) return vocabulary.aliases.get(source)!
  const translated: string[] = []
  let pos = 0
  while (pos < source.length) {
    const boundary = source.slice(pos).search(HAN)
    if (boundary !== 0) {
      const next = boundary < 0 ? source.length : pos + boundary
      translated.push(source.slice(pos, next))
      pos = next
      continue
    }

    let end = Math.min(source.length, pos + vocabulary.maxAliasLength)
    let found: string | undefined
    for (; end > pos; end--) {
      found = vocabulary.aliases.get(source.slice(pos, end))
      if (found !== undefined) break
    }
    if (found !== undefined) translated.push(found)
    pos = found === undefined ? pos + (source.codePointAt(pos)! > 0xffff ? 2 : 1) : end
  }
  return translated.join(' ').trim().replace(/\s+/g, ' ')
}

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'for',
  'find',
  'i',
  'in',
  'is',
  'like',
  'looking',
  'me',
  'of',
  'on',
  'please',
  'show',
  'the',
  'to',
  'want',
  'with',
])

function singular(token: string, vocabulary: Vocabulary): string {
  if (vocabulary.words.has(token)) return token
  const forms = [token.replace(/ies$/, 'y'), token.replace(/es$/, ''), token.replace(/s$/, '')]
  return forms.find((form) => vocabulary.words.has(form)) ?? token
}

export function blend(primary: Float32Array, style: Float32Array, styleWeight: number): Float32Array {
  return unit(primary.map((value, i) => value * (1 - styleWeight) + style[i] * styleWeight))
}

export function textQuery(text: string, vocabulary: Vocabulary): { vector: Float32Array; terms: string[] } | undefined {
  const translated = translate(text, vocabulary)
  const tokens = translated ? translated.split(' ') : []
  const parts: string[] = []

  for (let i = 0; i < tokens.length; ) {
    let end = Math.min(i + vocabulary.maxPhraseWords, tokens.length)
    for (; end > i; end--) {
      const phrase = tokens.slice(i, end).join(' ')
      const term = vocabulary.aliases.get(phrase) ?? phrase
      if (vocabulary.words.has(term) && (end - i > 1 || !STOP_WORDS.has(term))) {
        parts.push(term)
        break
      }
    }
    if (end === i) {
      const term = singular(tokens[i], vocabulary)
      if (!STOP_WORDS.has(tokens[i]) && vocabulary.words.has(term)) parts.push(term)
      end++
    }
    i = end
  }

  if (!parts.length) return undefined
  if (parts.length === 1) {
    const term = parts[0]
    const words = term.split(' ')
    const terms = words.length > 1 ? [term, singular(words.at(-1) ?? '', vocabulary)] : parts
    return { vector: wordVector(vocabulary, vocabulary.words.get(term) as number), terms }
  }

  // Favor the semantic head lightly while retaining every recognized modifier.
  const sum = new Float32Array(DIMENSION)
  const unique = [...new Set(parts)]
  const head = parts.at(-1)
  for (const term of unique) {
    const styled = term !== head ? vocabulary.styles.get(term) : undefined
    const row = styled ?? (vocabulary.words.get(term) as number)
    const weight = styled !== undefined ? 0.7 : term === head ? 1.25 : 1
    const vector = wordVector(vocabulary, row)
    for (let j = 0; j < DIMENSION; j++) sum[j] += vector[j] * weight
  }
  return { vector: unit(sum), terms: head ? [parts.join(' '), head] : [] }
}
