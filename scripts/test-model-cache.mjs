// Run against a local atlas build with VITE_V3_DOWNLOAD_BASE=/v3-preview.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { exploreEn as copy } from '../src/i18n/messages/explore.ts'

const [dir] = process.argv.slice(2)
if (!dir || process.argv.length !== 3) throw new Error('Usage: node scripts/test-model-cache.mjs <path-to-local-web>')
assert.ok(!resolve(dir).startsWith('\\\\'), 'Use a local directory, not a UNC path')
for (const path of ['index.html', 'en/explore/index.html', 'atlas/semantic/search/manifest.json']) {
  assert.ok(existsSync(resolve('dist', path)), `Missing dist/${path}. Build the site with a local semantic atlas first.`)
}

const names = ['config.json', 'model.json', 'tokenizer.json', 'tokenizer_config.json', 'model.int8.onnx']
const description = 'A tiny glowing mushroom grows beneath a mossy log beside a quiet forest path'
const timeout = 150000
const cacheText = (key) => copy[`explore.cache${key}`]

// Change the digest without breaking JSON, altering the configuration or changing the byte count.
function forge(bytes) {
  const source = bytes.toString('utf8')
  const changed = source.replace(/^(\s*\{)(\s)/, (_, start, space) => start + (space === ' ' ? '\n' : ' '))
  assert.notEqual(changed, source, 'Expected formatted V3 config.json')
  assert.deepEqual(JSON.parse(changed), JSON.parse(source))
  assert.equal(Buffer.byteLength(changed), bytes.length)
  return Buffer.from(changed)
}

// Observe real worker traffic without copying the bundle or replacing any worker responses.
function observeCache() {
  const trace = { reads: 0, writes: 0, probes: [], refined: [], error: '' }
  window.cacheTrace = trace
  for (const method of ['get', 'getAll', 'openCursor', 'put', 'add']) {
    const original = IDBObjectStore.prototype[method]
    IDBObjectStore.prototype[method] = function (...args) {
      if (this.transaction.db.name === 'pixel-atlas-encoders' && this.name === 'models') {
        if (method === 'put' || method === 'add') {
          trace.writes++
          if (trace.probes.at(-1) !== 'v3') trace.error = 'Cache write before successful V3 probe'
        } else trace.reads++
      }
      return original.apply(this, args)
    }
  }
  const post = Worker.prototype.postMessage
  Worker.prototype.postMessage = function (request, ...args) {
    if (request?.files || request?.vector) {
      const { seq, query, requireV3 } = request
      const previous = document.querySelector('.hero-tray button')
      const receive = ({ data }) => {
        if (data.seq !== seq) return
        this.removeEventListener('message', receive)
        if (requireV3) {
          trace.probes.push(data.error ? 'rejected' : data.vector?.length === 256 ? data.model : 'invalid')
        } else if (query) {
          if (data.error || !data.hits?.length || data.exact) trace.error = 'Unexpected vector retrieval response'
          else trace.refined.push(query)
          // The home tray has no method label. Require replacement of the vocabulary cards.
          if (previous) window.previousVocabularyCard = previous
        } else trace.error = 'Model probe did not require V3'
      }
      this.addEventListener('message', receive)
    }
    return post.call(this, request, ...args)
  }
}

async function checkStored(page, expected) {
  // Count keys only. The application must perform all payload reads itself.
  const count = await page.evaluate(async () => {
    const db = await new Promise((ok, fail) => {
      const open = indexedDB.open('pixel-atlas-encoders')
      open.onupgradeneeded = () => open.transaction.abort()
      open.onerror = () => fail(open.error)
      open.onsuccess = () => ok(open.result)
    })
    try {
      return await new Promise((ok, fail) => {
        const request = db.transaction('models').objectStore('models').count('v3-int8')
        request.onerror = () => fail(request.error)
        request.onsuccess = () => ok(request.result)
      })
    } finally {
      db.close()
    }
  })
  assert.equal(count, Number(expected), 'Unexpected persisted V3 record count')
}

async function collectResultCells(page) {
  const cards = page.locator('#results:not([hidden]):not([inert]) #matches button[data-cell]')
  await cards.first().locator('canvas').waitFor()
  const ordered = await page.evaluate(() => {
    const pager = document.querySelector('#page')
    const prev = document.querySelector('#prev')
    const next = document.querySelector('#next')
    const count = Number(/^Top ([\d,]+)\b/.exec(document.querySelector('#status').textContent)?.[1].replaceAll(',', ''))
    const pages = Number(/^1 \/ (\d+)$/.exec(pager.textContent)?.[1])
    if (!Number.isSafeInteger(count) || !Number.isSafeInteger(pages) || count < pages || pages < 1) {
      throw new Error('Invalid result total or starting page: ' + pager.textContent)
    }
    const cells = () => [...document.querySelectorAll('#matches button[data-cell]')].map((button) => button.dataset.cell)
    const first = cells()
    const all = []
    // Run the pager in one browser task without moving focus into the results.
    for (let index = 1; index <= pages; index++) {
      if (pager.textContent !== index + ' / ' + pages || next.disabled !== (index === pages)) {
        throw new Error('Unexpected result page: ' + pager.textContent)
      }
      all.push(...cells())
      if (index < pages) next.click()
    }
    for (let index = pages - 1; index >= 1; index--) {
      prev.click()
      if (pager.textContent !== index + ' / ' + pages) throw new Error('Could not restore page ' + index)
    }
    if (cells().join(',') !== first.join(',')) throw new Error('First result page changed during pagination')
    if (all.length !== count) throw new Error('Expected ' + count + ' result cells, got ' + all.length)
    if (new Set(all).size !== all.length) throw new Error('Duplicate result cells across pages')
    return all
  })
  await cards.first().locator('canvas').waitFor()
  return ordered
}

async function exercise(context, host, download) {
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  let encoders = 0
  page.on('worker', (worker) => {
    if (/\/encoder\.worker-[^/]+\.js$/.test(worker.url())) encoders++
  })
  const explore = host + '/en/explore/'
  const input = page.locator('input[name=q]')
  const controls = page.locator('#about #model-download')
  const action = (key) => controls.getByRole('button', { name: cacheText(key), exact: true })
  const open = async () => {
    await page.locator('#model-settings').click()
    assert.ok(await controls.isVisible(), 'Rebuild dist with VITE_V3_DOWNLOAD_BASE=/v3-preview')
  }
  const close = () => page.locator('#about [data-close]').click()
  const trace = () => page.evaluate(() => window.cacheTrace)
  const idle = { reads: 0, writes: 0, probes: [], refined: [], error: '' }
  const status = async (expected) => {
    const terminal = ['Hint', 'Saved', 'Active', 'Failed', 'Cancelled', 'Invalid', 'DeleteFailed', 'Unavailable'].map(cacheText)
    await page.waitForFunction((labels) => labels.includes(document.querySelector('#model-download [role=status]')?.textContent), terminal, { timeout })
    assert.equal(await controls.getByRole('status').textContent(), cacheText(expected))
  }
  const submit = async (text) => {
    await input.fill(text)
    await input.press('Enter')
  }
  const results = async (method) => {
    const label = copy[`explore.method${method}`]
    await page.waitForFunction(
      (expected) => {
        const retrieval = document.querySelector('#retrieval')
        return !retrieval.hidden && retrieval.textContent === expected && !document.querySelector('#results').inert
      },
      label,
      { timeout },
    )
    return collectResultCells(page)
  }

  await page.goto(explore)
  await submit(description)
  const vocabulary = await results('Vocabulary')
  await page.locator('#clear').click()
  await open()
  await status('Hint')
  await checkStored(page, false)
  assert.deepEqual(await trace(), idle)
  assert.equal(encoders, 0, 'Encoder started before download')

  for (const mode of ['failure', 'cancel', 'forged', 'valid']) {
    console.log(`Checking download: ${mode}`)
    const attempt = { mode, requests: [] }
    download.current = attempt
    try {
      if (mode === 'cancel') {
        await Promise.all([page.waitForRequest(host + '/v3-preview/model.json'), action('Download').click()])
        await action('Cancel').click()
      } else await action('Download').click()
      await status(mode === 'valid' ? 'Active' : mode === 'cancel' ? 'Cancelled' : 'Failed')
      assert.deepEqual(attempt.requests, mode === 'failure' || mode === 'cancel' ? names.slice(0, 2) : names)
    } finally {
      download.current = undefined
      await attempt.held?.abort()
    }
    const saved = mode === 'valid'
    await checkStored(page, saved)
    const state = await trace()
    assert.equal(state.error, '')
    assert.equal(state.writes, Number(saved))
    assert.equal(state.reads, 0)
    assert.deepEqual(state.probes, saved ? ['rejected', 'v3'] : mode === 'forged' ? ['rejected'] : [])
    assert.equal(encoders, state.probes.length)
    assert.ok(await action(saved ? 'Delete' : 'Download').isVisible())
  }
  await close()
  await submit(description)
  const model = await results('Model')
  await submit('slime')
  await results('Exact')
  const labels = await page.locator('#matches button[data-cell]').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')))
  assert.ok(labels.length && labels.every((label) => /^slime · \d+$/.test(label)))
  assert.deepEqual((await trace()).refined, [description])

  await page.locator('#clear').click()
  await page.reload()
  await open()
  await status('Saved')
  assert.deepEqual(await trace(), idle)
  assert.equal(encoders, 2, 'Reload started an encoder before search')
  await close()
  await submit(description)
  assert.deepEqual(await results('Model'), model)
  const reused = { reads: 1, writes: 0, probes: ['v3'], refined: [description], error: '' }
  assert.deepEqual(await trace(), reused)

  console.log('Checking same-origin continent search')
  await page.goto(host + '/')
  await page.locator('body.is-ready .ch-hero.is-active').waitFor()
  await page.locator('.hero-switch [data-world=continent]').click()
  await page.locator('.hero-regions button').first().waitFor({ state: 'attached' })
  assert.deepEqual(await trace(), idle)
  assert.equal(encoders, 3, 'Home started an encoder before search')
  await page.locator('.hero-search input[name=q]').fill(description)
  await page.waitForFunction(() => window.cacheTrace.error || (window.cacheTrace.refined.length && !window.previousVocabularyCard?.isConnected), null, {
    timeout,
  })
  assert.deepEqual(await trace(), reused)
  await page.locator('.hero-tray button:first-child canvas').waitFor({ state: 'attached' })

  await page.goto(explore)
  await open()
  await status('Saved')
  await action('Delete').click()
  await status('Hint')
  await checkStored(page, false)
  await close()
  await page.reload()
  await submit(description)
  assert.deepEqual(await results('Vocabulary'), vocabulary)
  await open()
  await status('Hint')
  assert.deepEqual(await trace(), idle)
  assert.equal(encoders, 4, 'Unexpected encoder startup during deletion or vocabulary fallback')
}

const download = {}
const streamToken = randomUUID()
const streamPath = '/v3-preview/model.int8.onnx'
const server = await preview({
  configFile: false,
  plugins: [
    {
      name: 'cache-check-local-stream',
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url !== streamPath) return next()
          if (req.method !== 'GET' || req.headers['x-cache-check-stream'] !== streamToken || !download.current) {
            res.writeHead(404).end()
            return
          }
          const file = resolve(dir, 'model.int8.onnx')
          res.writeHead(200, {
            'Content-Type': 'application/octet-stream',
            'Content-Length': statSync(file).size,
            'Cache-Control': 'no-store',
          })
          const stream = createReadStream(file)
          stream.on('error', (error) => res.destroy(error))
          res.on('close', () => stream.destroy())
          stream.pipe(res)
        })
      },
    },
  ],
  build: { outDir: 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false, cors: false },
})
const host = `http://127.0.0.1:${server.httpServer.address().port}`
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?.trim().replace(/^"(.*)"$/, '$1') || undefined,
    args: ['--enable-unsafe-swiftshader', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
  })
  const context = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' })
  const fatal = Promise.withResolvers()
  context.on('weberror', (event) => fatal.reject(event.error()))
  await context.addInitScript(observeCache)
  await context.routeWebSocket(/.*/, (socket) => {
    fatal.reject(new Error('Unexpected WebSocket'))
    return socket.close()
  })
  await context.route(/^https?:\/\//, async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    try {
      assert.equal(url.origin, host, 'External request blocked')
      assert.equal(request.method(), 'GET')
      assert.equal(request.postDataBuffer(), null)
      assert.ok(!url.search, 'Unexpected query sent to preview')
      const name = url.pathname.split('/').at(-1)
      if (!url.pathname.startsWith('/v3-preview/') && !names.includes(name) && !name.endsWith('.onnx')) {
        await route.continue()
        return
      }
      const attempt = download.current
      assert.ok(attempt, 'Model requested outside an explicit download')
      assert.ok(names.includes(name) && url.href === host + '/v3-preview/' + name, 'Unexpected model URL')
      assert.equal(name, names[attempt.requests.length], 'Duplicate or out-of-order model request')
      attempt.requests.push(name)
      if (name === 'model.json') {
        if (attempt.mode === 'failure') return await route.fulfill({ status: 503, body: '' })
        if (attempt.mode === 'cancel') {
          attempt.held = route
          return
        }
      }
      if (name === 'model.int8.onnx') {
        // Stream the large ONNX file over loopback without a base64 DevTools response.
        return await route.continue({ headers: { ...request.headers(), 'x-cache-check-stream': streamToken } })
      }
      const bytes = await readFile(resolve(dir, name))
      const body = attempt.mode === 'forged' && name === 'config.json' ? forge(bytes) : bytes
      await route.fulfill({ body, contentType: 'application/octet-stream', headers: { 'Cache-Control': 'no-store' } })
    } catch (error) {
      fatal.reject(error)
      await route.abort()
    }
  })
  try {
    await Promise.race([exercise(context, host, download), fatal.promise])
  } catch (error) {
    if (error.name === 'TimeoutError') {
      const page = context.pages()[0]
      if (page && !page.isClosed()) {
        console.error(
          'Last observed state',
          await page.evaluate(() => ({
            cache: document.querySelector('#model-download [role=status]')?.textContent,
            method: document.querySelector('#retrieval')?.textContent,
            trace: window.cacheTrace,
          })),
        )
      }
    }
    throw error
  }
  await context.close()
  console.log('V3 failure, cancellation, integrity, persistence, exact priority, home reuse and deletion passed.')
} finally {
  await browser?.close()
  await server.close()
}
