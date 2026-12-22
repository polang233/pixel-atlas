import { DIMENSION } from './query.ts'

export interface Shard {
  cells: Uint32Array
  subjects: Uint32Array
  inverseNorms: Float32Array
  vectors: Int8Array
}

export interface Candidate {
  cell: number
  subject: number
  score: number
  shard: Shard
  shardId: number
  row: number
}

export function readShard(buffer: ArrayBuffer, count: number): Shard {
  if (buffer.byteLength !== count * (12 + DIMENSION)) throw new Error('Invalid image shard size')
  return {
    cells: new Uint32Array(buffer, 0, count),
    subjects: new Uint32Array(buffer, 4 * count, count),
    inverseNorms: new Float32Array(buffer, 8 * count, count),
    vectors: new Int8Array(buffer, 12 * count),
  }
}

export function dot(vector: Float32Array, index: Float32Array | Int8Array, offset: number): number {
  let score = 0
  for (let i = 0; i < DIMENSION; i++) score += vector[i] * index[offset + i]
  return score
}

function similarity(a: Candidate, b: Candidate): number {
  let score = 0
  const aOffset = a.row * DIMENSION
  const bOffset = b.row * DIMENSION
  const av = a.shard.vectors
  const bv = b.shard.vectors
  for (let i = 0; i < DIMENSION; i++) score += av[aOffset + i] * bv[bOffset + i]
  return score * a.shard.inverseNorms[a.row] * b.shard.inverseNorms[b.row]
}

export function diversify(candidates: Candidate[], limit: number, mode: 'precise' | 'text' | 'locked' | 'similar'): Candidate[] {
  if (mode === 'precise') return candidates.slice(0, limit)
  const selected: Candidate[] = []
  const subjectCounts = new Map<number, number>()
  const duplicateScores = new Float32Array(candidates.length)
  const subjectWeight = mode === 'text' ? 0.035 : 0
  const visualWeight = mode === 'text' ? 0.12 : mode === 'locked' ? 0.075 : 0.045

  for (let i = 0; i < limit && candidates.length; i++) {
    let best = 0
    let bestScore = -Infinity
    for (let j = 0; j < candidates.length; j++) {
      const candidate = candidates[j]
      const subjectPenalty = subjectWeight * Math.min(3, subjectCounts.get(candidate.subject) ?? 0)
      const score = candidate.score - duplicateScores[j] * visualWeight - subjectPenalty
      if (score > bestScore) {
        best = j
        bestScore = score
      }
    }
    const winner = candidates[best]
    selected.push({ ...winner, score: bestScore })
    subjectCounts.set(winner.subject, (subjectCounts.get(winner.subject) ?? 0) + 1)
    duplicateScores[best] = duplicateScores[candidates.length - 1]
    candidates[best] = candidates[candidates.length - 1]
    candidates.pop()

    for (let j = 0; j < candidates.length; j++) {
      const likeness = similarity(winner, candidates[j])
      duplicateScores[j] = Math.max(duplicateScores[j], likeness)
    }
  }
  return selected
}
