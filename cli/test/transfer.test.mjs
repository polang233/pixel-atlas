import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { steadyFetch } from '../../src/semantic/engine/transfer.ts'

const limits = { answer: 100, silence: 100 }
const timeout = { timeout: 10_000 }

async function serve(t, handle) {
  const server = createServer(handle)
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()))
    server.closeAllConnections()
  }))
  await once(server.listen(0, '127.0.0.1'), 'listening')
  const url = `http://127.0.0.1:${server.address().port}/asset`
  return (init) => fetch(url, init)
}

async function startBody(t, init) {
  const opened = Promise.withResolvers()
  const request = await serve(t, (_request, response) => {
    response.writeHead(200, { 'Content-Type': 'text/plain' })
    response.flushHeaders()
    opened.resolve(response)
  })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const response = await steadyFetch(request, init, limits)
  return { response, peer: await opened.promise }
}

test('native fetch can keep delivering bytes beyond the answer and idle timeouts', timeout, async (t) => {
  const { response, peer } = await startBody(t)
  assert.equal(response.headers.get('content-type'), 'text/plain')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()

  for (const chunk of ['A', 'B', 'C']) {
    const next = reader.read()
    // Let the pending stream pull arm its watchdog before advancing the clock.
    await setImmediate()
    t.mock.timers.tick(75)
    peer.write(chunk)
    const { done, value } = await next
    assert.equal(done, false)
    assert.equal(decoder.decode(value), chunk)
  }

  peer.end()
  assert.deepEqual(await reader.read(), { done: true, value: undefined })
})

test('native fetch times out after a partial body stops progressing', timeout, async (t) => {
  const { response, peer } = await startBody(t)
  const reader = response.body.getReader()
  peer.write('A')
  assert.deepEqual(await reader.read(), { done: false, value: Uint8Array.of(65) })

  const pending = reader.read()
  const rejected = assert.rejects(pending, { name: 'TimeoutError' })
  await setImmediate()
  t.mock.timers.tick(limits.silence)
  await rejected
})

test('native fetch times out before the server sends headers', timeout, async (t) => {
  const received = Promise.withResolvers()
  const request = await serve(t, () => received.resolve())
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const pending = steadyFetch(request, {}, limits)
  const rejected = assert.rejects(pending, { name: 'TimeoutError' })
  await received.promise
  t.mock.timers.tick(limits.answer)
  await rejected
})

test('headers alone do not prevent a first-body-byte timeout', timeout, async (t) => {
  const { response } = await startBody(t)
  const rejected = assert.rejects(response.text(), { name: 'TimeoutError' })
  await setImmediate()
  t.mock.timers.tick(limits.silence)
  await rejected
})

test('external cancellation reaches a pending native fetch body read', timeout, async (t) => {
  const controller = new AbortController()
  const { response } = await startBody(t, { signal: controller.signal })
  const reason = new Error('caller cancelled')
  const rejected = assert.rejects(response.text(), (error) => error === reason)
  controller.abort(reason)
  await rejected
})

test('native fetch returns HTTP errors with the original status, headers, and body', timeout, async (t) => {
  const request = await serve(t, (_request, response) => {
    response.writeHead(503, { 'Retry-After': '30' }).end('try again')
  })
  const response = await steadyFetch(request)
  assert.equal(response.ok, false)
  assert.equal(response.status, 503)
  assert.equal(response.headers.get('retry-after'), '30')
  assert.equal(await response.text(), 'try again')
})

test('searches sharing a custom reader keep a single pending manifest when the first is cancelled', timeout, async (t) => {
  const { SearchEngine } = await import('../../src/semantic/engine/search.ts')
  const started = Promise.withResolvers()
  const manifest = Promise.withResolvers()
  const requests = []
  const engine = new SearchEngine(async (url, { signal }) => {
    requests.push({ url, signal })
    started.resolve()
    const response = await manifest.promise
    signal.throwIfAborted()
    return response
  }, { shares: true })
  const finishManifest = () => manifest.resolve(new Response(null, { status: 503 }))
  t.after(finishManifest)

  const base = 'https://example.test/atlas/semantic/search'
  const query = { base, seq: 1, query: 'tomato', style: '', limit: 10 }
  const previous = new AbortController()
  const reason = new Error('query superseded')
  const first = assert.rejects(engine.search(query, previous.signal), (error) => error === reason)
  await Promise.race([started.promise, first])

  const next = engine.search({ ...query, seq: 2, query: 'potato' }, new AbortController().signal)
  const second = assert.rejects(next, { name: 'SearchAssetError', asset: 'manifest.json', status: 503 })
  await Promise.all([
    second,
    (async () => {
      previous.abort(reason)
      await first
      assert.deepEqual(requests.map(({ url }) => url), [`${base}/manifest.json`])
      assert.equal(requests[0].signal.aborted, false)
      finishManifest()
    })(),
  ])
  assert.equal(requests.length, 1)
})

test('searches sharing a custom reader reject file URLs before reading assets', async () => {
  const { SearchEngine } = await import('../../src/semantic/engine/search.ts')
  let reads = 0
  const engine = new SearchEngine(async () => {
    reads += 1
    return new Response(null, { status: 503 })
  }, { shares: true })
  const query = { base: 'file:///atlas/semantic/search', seq: 1, query: 'tomato', style: '', limit: 10 }

  await assert.rejects(engine.search(query, new AbortController().signal), /Search base must be an absolute asset URL/)
  assert.equal(reads, 0)
})
