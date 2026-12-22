const base = new URL('/atlas/semantic/search', location.href).href
const worker = new Worker(new URL('../../src/semantic/engine/search.worker.ts', import.meta.url), { type: 'module' })
const responses = []
const pending = new Map()
let sequence = 0

worker.addEventListener('message', ({ data }) => {
  responses.push(data.seq)
  pending.get(data.seq)?.resolve(data)
})

worker.addEventListener('error', (event) => {
  for (const waiter of pending.values()) waiter.reject(new Error(event.message))
})

function check(condition, message) {
  if (!condition) throw new Error(message)
}

function send(params = {}) {
  const seq = ++sequence
  let timeout
  const started = performance.now()
  const response = new Promise((resolve, reject) => {
    timeout = setTimeout(() => reject(new Error(`Worker request ${seq} timed out`)), 30000)
    pending.set(seq, { resolve, reject })
    worker.postMessage({ seq, base, query: '', style: '', limit: 20, ...params })
  })
    .then((result) => ({ ...result, ms: Math.round(performance.now() - started) }))
    .finally(() => {
      clearTimeout(timeout)
      pending.delete(seq)
    })
  return { seq, response }
}

async function search(params) {
  const result = await send(params).response
  check(!result.error, result.error)
  check(result.hits.length === 20, `Expected 20 hits for ${JSON.stringify(params)}`)
  check(new Set(result.hits.map(({ cell }) => cell)).size === 20, 'Duplicate search cells')
  for (const [i, hit] of result.hits.entries()) {
    check(Number.isInteger(hit.cell) && hit.cell >= 0 && hit.cell < 1344 ** 2, 'Invalid color-map cell')
    check(typeof hit.subject === 'string' && Number.isFinite(hit.score), 'Invalid hit')
    check(i === 0 || hit.score <= result.hits[i - 1].score, 'Scores are unordered')
  }
  return result
}

async function cellVector(cell) {
  const manifest = await fetch(`${base}/manifest.json`).then((r) => r.json())
  const directory = `${base}/${manifest.generation}`
  const block = Math.floor(cell / 16384)
  const locations = new Uint32Array(await fetch(`${directory}/cells/${block}.bin`).then((r) => r.arrayBuffer()))
  const packed = locations[cell % 16384]
  const id = packed >>> 20
  const row = packed & ((1 << 20) - 1)
  const count = manifest.sizes[id]
  const shard = await fetch(`${directory}/shards/${id}.bin`).then((r) => r.arrayBuffer())
  const scale = new Float32Array(shard, 8 * count, count)[row]
  return Float32Array.from(new Int8Array(shard, 12 * count + row * 256, 256), (value) => value * scale)
}

async function run() {
  const english = await search({ query: 'red longsword' })
  const coldBytes = Number(await fetch('/retrieval-cold-bytes').then((r) => r.text()))
  const chinese = await search({ query: '红色长剑' })
  check(JSON.stringify(chinese.hits) === JSON.stringify(english.hits), 'Chinese and English exact phrase paths differ')
  const mixed = await search({ query: '帮我找 glowing blue 蘑菇' })
  const mushroom = await search({ query: 'glowing blue mushroom' })
  check(JSON.stringify(mixed.hits) === JSON.stringify(mushroom.hits), 'Mixed-language segmentation differs')
  const pageQueries = [
    ['地牢宝箱', 'dungeon treasure chest'],
    ['深海生物', 'deep sea creature'],
    ['史莱姆', 'slime'],
    ['赛博朋克', 'cyberpunk'],
    ['克苏鲁', 'cthulhu'],
  ]
  const pageSamples = {}
  for (const [zh, en] of pageQueries) {
    const translated = await search({ query: zh })
    const reference = await search({ query: en })
    check(JSON.stringify(translated.hits) === JSON.stringify(reference.hits), `Page alias differs: ${en}`)
    pageSamples[en] = translated.hits.slice(0, 3).map((hit) => hit.subject)
    if (en === 'deep sea creature') {
      const marine = /fish|squid|nautilus|octopus|kraken|calamari|sea |crab/
      check(translated.hits.slice(0, 5).filter((hit) => marine.test(hit.subject)).length >= 3,
        'Deep sea search lost relevant marine results')
    }
  }
  const styled = await search({ query: 'cat', style: 'cyberpunk' })
  const plain = await search({ query: 'cat' })
  check(styled.hits[0].cell !== plain.hits[0].cell, 'Style did not change the best result')
  const locked = await search({ subject: 'Cat', style: 'cyberpunk' })
  check(locked.hits.every((hit) => hit.subject === 'cat'), 'Subject lock leaked other labels')
  const seed = plain.hits[0].cell
  const similar = await search({ similar: seed, query: 'unrecognized query', vector: new Float32Array(256) })
  check(similar.hits.every((hit) => hit.cell !== seed), 'Image search returned the seed')
  check(similar.hits[0].score > 0.85, 'Image search did not find a close match')
  const vector = await cellVector(seed)
  const encoded = await search({ query: 'unrecognized query', vector })
  check(encoded.hits[0].cell === seed, 'Provided vector did not retrieve its source')
  const varied = await search({ query: 'weapon' })
  check(new Set(varied.hits.map((hit) => hit.subject)).size >= 8, 'Broad query lacks label diversity')
  const unknown = await send({ query: 'qzxwvtneverencoded' }).response
  check(unknown.hits.length === 0 && !unknown.error, 'Unsupported terms should produce an empty result')

  const failed = await send({ base: `${location.origin}/retry`, query: 'cat' }).response
  check(failed.hits.length === 0 && failed.error?.includes('503'), 'HTTP failure was not reported')
  const retried = await search({ base: `${location.origin}/retry`, query: 'cat' })
  check(JSON.stringify(retried.hits) === JSON.stringify(plain.hits), 'Retry after asset failure differed')
  const stale = send({ base: `${location.origin}/stale`, query: 'cat' })
  // Observe even an incorrect response, while letting the intentionally suppressed wait settle.
  void stale.response.catch(() => {})
  await new Promise((resolve) => setTimeout(resolve, 40))
  const current = await search({ query: 'cat' })
  worker.postMessage({ seq: -1, base, query: 'dog', style: '', limit: 20 })
  await new Promise((resolve) => setTimeout(resolve, 550))
  check(!responses.includes(-1) && !responses.includes(stale.seq) &&
    responses.filter((seq) => seq === current.seq).length === 1,
    'Replacement request emitted a stale or duplicate response')

  return {
    requests: sequence,
    coldMs: english.ms,
    coldBytes,
    warmMs: chinese.ms,
    imageMs: similar.ms,
    lockedMs: locked.ms,
    weaponSubjects: new Set(varied.hits.map((hit) => hit.subject)).size,
    boostedCatSample: styled.hits.slice(0, 5).map((hit) => hit.subject),
    nearestCosine: similar.hits[0].score,
    pageSamples,
  }
}

run()
  .then((summary) => { window.searchTestResult = { ok: true, summary } })
  .catch((error) => { window.searchTestResult = { ok: false, error: error.stack } })
  .finally(() => worker.terminate())
