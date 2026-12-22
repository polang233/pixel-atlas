import { SearchEngine, type SearchRequest, type SearchResponse } from './search.ts'

const worker = self as unknown as {
  addEventListener(type: 'message', listener: (event: MessageEvent<SearchRequest>) => void): void
  postMessage(response: SearchResponse): void
}

const engine = new SearchEngine()

async function retrieve(request: SearchRequest, signal: AbortSignal) {
  const { parts } = request
  if (!parts?.length) return engine.searchWithDetails(request, signal)
  const seen = new Set<number>()
  const hits: SearchResponse['hits'] = []
  // Keep a bounded request queue and give each part a fair share.
  for (const [part, query] of parts.entries()) {
    if (hits.length >= request.limit) break
    const quota = Math.ceil((request.limit - hits.length) / (parts.length - part))
    const candidates = await engine.search({ ...request, query, explore: undefined, parts: undefined, limit: quota + 6 }, signal)
    let used = 0
    for (const item of candidates) {
      if (seen.has(item.cell)) continue
      hits.push({ ...item, part })
      seen.add(item.cell)
      if (++used === quota) break
    }
  }
  return { hits }
}
let active: { seq: number; controller: AbortController } | undefined

worker.addEventListener('message', async ({ data }) => {
  if (active && data.seq < active.seq) return
  active?.controller.abort()
  const controller = new AbortController()
  active = { seq: data.seq, controller }
  let response: SearchResponse
  try {
    response = { seq: data.seq, ...(await retrieve(data, controller.signal)) }
  } catch (error) {
    if (controller.signal.aborted) return
    response = { seq: data.seq, hits: [], error: error instanceof Error ? error.message : String(error) }
    // Cancel sibling fetches after one asset fails. The next request can retry.
    controller.abort()
  }
  // Let queued messages replace completed work before posting its response.
  await new Promise((resolve) => setTimeout(resolve, 0))
  if (active.controller === controller) worker.postMessage(response)
})
