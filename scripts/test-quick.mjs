// Run against a local build with VITE_QUICK_BASE and the real semantic atlas.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const space = process.argv.includes('--space')
const server = await preview({
  configFile: false,
  publicDir: false,
  build: { outDir: space ? '.local/semantic/space' : 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
})
const host = `http://127.0.0.1:${server.httpServer.address().port}`
const url = (q) => host + (space ? '/?lang=en&q=' : '/en/explore/?q=') + encodeURIComponent(q)
const first = '#results:not([inert]) #matches button:first-child canvas'
const more = '**/quick/**/*-more.webp'
let browser
const errors = []

async function open() {
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1366, height: 900 } })
  const requests = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => requests.push(new URL(r.url()).pathname))
  await page.context().route(/^https?:/, (route) => (new URL(route.request().url()).origin === host ? route.continue() : route.abort()))
  await page.context().routeWebSocket(/.*/, (socket) => socket.close())
  return { page, requests }
}

/** With every script and style held back, only the HTML can start a download. The page must then take it over. */
async function checkStart(address, starts) {
  const { page, requests } = await open()
  const assets = Promise.withResolvers()
  await page.route('**/assets/**', async (route) => {
    await assets.promise
    await route.continue()
  })
  try {
    await page.goto(address, { waitUntil: 'commit' })
    // The styles still block rendering, so there are no animation frames to poll on.
    await page.waitForFunction(() => document.readyState !== 'loading', null, { polling: 50 })
    const started = await page.evaluate(() => Object.keys(window.quickStart ?? {}))
    for (const suffix of ['.json', '.webp'])
      assert.equal(
        started.some((url) => url.endsWith(suffix)),
        starts,
        `${suffix} at ${address}`,
      )
  } finally {
    assets.resolve()
  }
  if (starts) {
    await page.waitForSelector(first)
    const packs = requests.filter((p) => /\/quick\/[^/]+\/\d+\.(?:json|webp)$/.test(p))
    assert.ok(packs.length >= 2)
    assert.equal(new Set(packs).size, packs.length, `Downloaded twice: ${packs}`)
  }
  // Closing cancels requests that the handlers may still be passing on.
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.context().unrouteAll({ behavior: 'ignoreErrors' })
  await page.close()
}

try {
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?.trim().replace(/^"(.*)"$/, '$1') || undefined })
  await checkStart(`${host}${space ? '/' : '/explore/'}?q=${encodeURIComponent('番茄')}`, true)
  await checkStart(url(' Tomato '), true)
  await checkStart(`${url('tomato')}&mode=explore`, false)
  await checkStart(`${url('tomato')}&style=dungeon`, false)
  await checkStart(url('"></>'), false)
  await checkStart(url(''), false)
  const { page, requests } = await open()
  const cells = () => page.locator('#matches button[data-cell]').evaluateAll((buttons) => buttons.map((b) => b.dataset.cell))
  const painted = (n) =>
    page.waitForFunction((n) => {
      const buttons = Array.from(document.querySelectorAll('#results:not([inert]) #matches button[data-cell]')).slice(0, n)
      return (
        buttons.length === n &&
        buttons.every((b) => {
          const canvas = b.querySelector('canvas')
          return (
            canvas &&
            canvas
              .getContext('2d')
              .getImageData(0, 0, canvas.width, canvas.height)
              .data.some((v, i) => i % 4 === 3 && v)
          )
        })
      )
    }, n)
  const tail = Promise.withResolvers()
  await page.route(more, async (route) => {
    await tail.promise
    await route.continue()
  })
  try {
    await page.goto(url('番茄'), { waitUntil: 'domcontentloaded' })
    await painted(12)
    assert.ok(requests.some((p) => /\/quick\/[^/]+\/\d+\.webp$/.test(p)))
    assert.equal(await page.locator('#matches button:nth-child(13) canvas').count(), 0)
    assert.ok(!requests.some((p) => p.includes('/shards/')))
  } finally {
    tail.resolve()
  }
  await painted(13)
  await page.unroute(more)
  // A correction banner can change page height. Compare every ranked cell across pages.
  const allCells = async () => {
    await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    })
    const ids = await cells()
    while (await page.isEnabled('#next')) {
      assert.ok(ids.length < 96)
      await page.click('#next')
      ids.push(...(await cells()))
    }
    assert.equal(ids.length, 96)
    return ids
  }
  const tomato = await allCells()
  assert.ok(tomato.length >= 13)
  await page.goto(url('tomao'))
  await page.waitForSelector(first)
  assert.deepEqual(await allCells(), tomato)
  assert.match(await page.locator('#correction span').textContent(), /tomato/i)
  await page.locator('#literal').click()
  await page.waitForSelector('#correction', { state: 'hidden' })
  assert.equal(await page.inputValue('[name=q]'), 'tomao')
  for (const [typed, target] of [
    ['drgaon', 'dragon'],
    ['sheild', 'shield'],
    ['purpel poiton', 'purple potion'],
  ]) {
    await page.goto(url(typed), { waitUntil: 'domcontentloaded' })
    await page.waitForSelector(first)
    await page.waitForSelector('#correction:visible')
    assert.ok((await page.locator('#correction span').textContent()).includes(target))
    assert.equal(await page.inputValue('[name=q]'), typed)
    assert.equal(new URL(page.url()).searchParams.get('q'), typed)
  }
  const shards = '**/semantic/search/**'
  const gate = Promise.withResolvers()
  await page.context().route(shards, async (route) => {
    await gate.promise
    await route.continue()
  })
  try {
    await page.goto(url('glowing blue dragon'), { waitUntil: 'domcontentloaded' })
    await page.waitForFunction(() => document.querySelector('#retrieval').textContent === 'Subject preview')
    await painted(12)
    await page.fill('[name=q]', 'tomato')
    await page.waitForFunction(() => document.querySelector('#retrieval').textContent === 'Exact subject')
  } finally {
    gate.resolve()
  }
  await page.context().unroute(shards)
  await painted(12)
  assert.deepEqual(await allCells(), tomato)
  // Missing quick index must produce the same results through the regular engine.
  await page.route('**/quick/**/*.json', (route) => route.fulfill({ status: 404 }))
  await page.goto(url('tomato'))
  await page.waitForSelector(first)
  assert.deepEqual(await allCells(), tomato)
  assert.deepEqual(errors, [])
  console.log('Passed early downloads, staged images, spelling, original query, cancellation and full-engine fallback.')
} finally {
  await browser?.close()
  await server.close()
}
