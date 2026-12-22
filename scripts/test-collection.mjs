// Run with node scripts/test-collection.mjs against dist with a local atlas.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

// src/zip.ts writes STORE entries with sizes in the local headers.
function readManifest(bytes) {
  let offset = 0
  while (bytes.readUInt32LE(offset) === 0x04034b50) {
    assert.equal(bytes.readUInt16LE(offset + 8), 0)
    const size = bytes.readUInt32LE(offset + 18)
    const nameEnd = offset + 30 + bytes.readUInt16LE(offset + 26)
    const name = bytes.toString('utf8', offset + 30, nameEnd)
    const start = nameEnd + bytes.readUInt16LE(offset + 28)
    offset = start + size
    assert.ok(offset <= bytes.length)
    if (name === 'manifest.json') return JSON.parse(bytes.toString('utf8', start, offset))
  }
  assert.fail('Missing manifest.json')
}

const server = await preview({
  configFile: false,
  build: { outDir: 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
})
let browser
try {
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`
  const explore = `${origin}/en/explore/`
  const search = `${explore}?q=slime`
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?.trim().replace(/^"(.*)"$/, '$1') || undefined,
    args: ['--enable-unsafe-swiftshader', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--no-proxy-server', '--mute-audio'],
  })
  const context = await browser.newContext({
    viewport: { width: 1100, height: 700 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    acceptDownloads: true,
  })
  context.setDefaultTimeout(30000)
  await context.route(/^https?:\/\//, (route) => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()))
  await context.routeWebSocket(/.*/, (socket) => socket.close())
  await context.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText(value) {
          if (window.denyCopy) throw new DOMException('Denied', 'NotAllowedError')
          window.copied = value
        },
      },
    })
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  const click = (selector) => page.locator(selector).click()
  const pressed = async (selector, value) => assert.equal(await page.locator(selector).getAttribute('aria-pressed'), String(value))
  const pixels = (selector) => page.locator(`${selector} canvas`).evaluate((canvas) => canvas.toDataURL())
  const first = '#results:not([hidden]):not([inert]) #matches button:first-child'
  const cell = async () => {
    await page.locator(`${first} canvas`).waitFor()
    const id = await page.locator(first).getAttribute('data-cell')
    assert.match(id, /^\d+$/)
    return Number(id)
  }
  const checkDetail = async (url, image) => {
    assert.equal(await pixels('#detail[open]'), image)
    assert.equal(page.url(), url)
    assert.equal(await page.locator('#share-url').inputValue(), url)
  }

  await page.goto(search)
  // Region tabs can change the page size when the map finishes loading.
  await page.locator('#count:not(:empty)').waitFor({ state: 'attached' })
  const a = await cell()
  const image = await pixels(first)
  await click('#select')
  await pressed('#select', true)
  assert.ok(await page.locator('#export').isDisabled())
  const extra = '#matches button:nth-child(2)'
  await page.locator(`${extra} canvas`).waitFor()
  await click(extra)
  await pressed(extra, true)
  await click(extra)
  await pressed(extra, false)
  assert.ok(await page.locator('#export').isDisabled())

  // Select in reverse order to distinguish search rank from insertion order.
  await click('#next')
  const b = await cell()
  assert.notEqual(b, a)
  await click(first)
  await pressed(first, true)
  await click('#prev')
  assert.equal(await cell(), a)
  await click(first)
  await pressed(first, true)
  await click('#next')
  assert.equal(await cell(), b)
  await pressed(first, true)
  const [download] = await Promise.all([page.waitForEvent('download'), click('#export')])
  const manifest = readManifest(await readFile(await download.path()))
  assert.deepEqual(
    manifest.sprites.map(({ cell, x, y }) => [cell, x, y]),
    [
      [a, 0, 0],
      [b, 16, 0],
    ],
  )
  await click('#clear-selection')
  await pressed('#select', false)
  assert.ok(await page.locator('#clear-selection').isHidden())
  await click('#select')
  await pressed(first, false)
  await click('#prev')
  assert.equal(await cell(), a)
  await pressed(first, false)
  assert.ok(await page.locator('#export').isDisabled())
  await click('#select')

  const link = `${search}&cell=${a}`
  await click(first)
  await checkDetail(link, image)
  await pressed('#favorite', false)
  await click('#favorite')
  await pressed('#favorite', true)
  await click('#copy-link')
  assert.equal(await page.evaluate(() => window.copied), link)
  await page.goBack()
  await page.locator('#detail[open]').waitFor({ state: 'detached' })
  assert.equal(page.url(), search)
  assert.equal(await cell(), a)

  await page.reload()
  await cell()
  await click('#saved')
  const saved = '#library[open] #saved-items button'
  assert.equal(await pixels(saved), image)
  await click(saved)
  await checkDetail(link, image)
  await pressed('#favorite', true)
  await click('#favorite')
  await pressed('#favorite', false)
  await click('#detail [data-close]')
  await page.waitForURL(search)
  await page.reload()
  await cell()
  await click('#saved')
  await page.locator('#library[open]').waitFor()
  assert.equal(await page.locator(saved).count(), 0)

  const direct = `${explore}?cell=${a}`
  await page.goto(direct)
  await checkDetail(direct, image)
  await pressed('#favorite', false)
  await page.evaluate(() => {
    window.denyCopy = true
  })
  await click('#copy-link')
  const field = page.locator('#share-url')
  await field.waitFor()
  assert.equal(await field.evaluate((input) => input.value.slice(input.selectionStart, input.selectionEnd)), direct)
  await click('#detail [data-close]')
  await page.waitForURL(explore)
  assert.ok(await page.locator('#detail').isHidden())
  assert.deepEqual(errors, [])
  console.log(`Collection passed: cells ${a}, ${b}, selected ZIP, favorites and detail links.`)
} finally {
  try {
    await browser?.close()
  } finally {
    await server.close()
  }
}
