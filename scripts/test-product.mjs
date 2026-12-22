// Run against dist with a local atlas, including the semantic map and search index.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const server = await preview({
  configFile: false,
  build: { outDir: 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
})
const host = `http://127.0.0.1:${server.httpServer.address().port}`
const hero = 'body.is-ready .ch-hero.is-active'
const input = '.hero-search input[name=q]'
const result = '.hero-tray button:first-child canvas'
const match = '#results:not([hidden]):not([inert]) #matches button:first-child canvas'
const locale = (root) => (root === '/' ? 'zh-CN' : 'en')

function checkUrl(href, path, params, hash = '') {
  const url = new URL(href)
  assert.equal(url.origin, host)
  assert.equal(url.pathname, path)
  assert.equal(url.hash, hash)
  for (const [key, value] of Object.entries(params)) {
    assert.deepEqual(url.searchParams.getAll(key), value === null ? [] : [value], `${key} in ${href}`)
  }
}

async function checkView(page, root, view) {
  await page.waitForSelector(hero)
  assert.equal(await page.locator('html').getAttribute('lang'), locale(root))
  for (const name of ['planet', 'continent']) {
    const button = page.locator(`.hero-switch [data-world=${name}]`)
    await button.waitFor()
    assert.equal(await button.getAttribute('aria-pressed'), String(name === view))
  }
  const continent = view === 'continent'
  await page.locator('.hero-world canvas').waitFor({ state: continent ? 'visible' : 'hidden' })
  if (continent) await page.locator('.hero-regions button').first().waitFor({ state: 'attached' })
  else await page.locator('.hero-gl').waitFor()
}

async function checkLayout(page, selectors) {
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const boxes = []
  for (const selector of selectors) {
    const control = page.locator(selector)
    await control.waitFor()
    const box = await control.boundingBox()
    const { width, height } = page.viewportSize()
    assert.ok(box.x >= -1 && box.y >= -1 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1, `Clipped: ${selector}`)
    for (const other of boxes) {
      const dx = Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x)
      const dy = Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y)
      assert.ok(dx <= 1 || dy <= 1, `Overlap: ${selector} and ${other.selector}`)
    }
    boxes.push({ ...box, selector })
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), page.viewportSize().width)
}

async function readCard(page) {
  await page.waitForSelector('.hero-card:not([hidden]) .meta b')
  const cell = new URL(page.url()).searchParams.get('cell')
  assert.match(cell, /^\d+$/)
  const meta = await page.locator('.hero-card .meta').innerText()
  assert.equal(meta.match(/#([\d,]+)\s*·/)?.[1].replaceAll(',', ''), cell, meta)
  const image = await page.locator('.hero-card canvas').evaluate((canvas) => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, 16, 16).data
    return pixels.some((v, i) => i % 4 === 3 && v) ? canvas.toDataURL() : null
  })
  assert.ok(image, `Blank sprite at cell ${cell}`)
  return { cell, image }
}

async function openTool(page, root, q, sprite) {
  const link = page.locator('.explore-link')
  const params = { q, cell: sprite?.cell ?? null }
  const path = root + 'explore/'
  checkUrl(await link.evaluate((el) => el.href), path, params)
  await link.click()
  await page.waitForURL((url) => url.pathname === path)
  await page.waitForSelector(sprite ? '#detail[open]' : match)
  checkUrl(page.url(), path, params)
  assert.equal(await page.locator('input[name=q]').inputValue(), q)
  if (sprite) assert.equal(await page.locator('#detail canvas').evaluate((canvas) => canvas.toDataURL()), sprite.image)
}

async function checkOutro(page, root) {
  const en = root === '/en/'
  const open = async () => {
    await page.goto(host + root + '#outro')
    await page.waitForSelector('body.is-ready .ch-outro.is-active')
    assert.equal(await page.locator('html').getAttribute('lang'), locale(root))
  }
  for (const [action, query] of [
    ['search', ''],
    ['example', en ? 'blue chest' : '蓝色宝箱'],
    ['batch', en ? 'slime' : '史莱姆'],
  ]) {
    await open()
    await page.locator(`[data-outro-${action}]`).click()
    await page.waitForSelector(hero)
    await page.waitForFunction(([selector, q]) => document.querySelector(selector).value === q && document.activeElement.matches(selector), [input, query])
    if (query) {
      await page.waitForSelector(result, { state: 'attached' })
      checkUrl(page.url(), root, { q: query }, '#hero')
    }
  }
  const queries = en ? ['abandoned mine', 'neon city'] : ['废弃矿洞', '霓虹城市']
  for (const q of queries) {
    await open()
    const kits = page.locator('.ch-outro a[data-outro-kit]')
    assert.equal(await kits.count(), 2)
    const link = kits.nth(queries.indexOf(q))
    const path = root + 'explore/'
    checkUrl(await link.evaluate((el) => el.href), path, { q, kit: '1' })
    await link.click()
    await page.waitForSelector(match)
    checkUrl(page.url(), path, { q, kit: '1' })
    assert.equal(await page.locator('input[name=q]').inputValue(), q)
    assert.equal(await page.locator('#kit').getAttribute('aria-pressed'), 'true')
    assert.equal(await page.locator('#groups button').count(), 6)
  }
}

async function checkHome(page, root, phone) {
  const other = root === '/' ? '/en/' : '/'
  const search = page.locator(input)
  const switchTo = async (view) => {
    await page.locator(`.hero-switch [data-world=${view}]`).click()
    await checkView(page, root, view)
    checkUrl(page.url(), root, { v: view }, '#hero')
  }
  const mobileControls = ['[data-world=planet]', '[data-world=continent]', '.lang-switch a:visible', input, '.dice', '.hero-drawer', '.hero-zoom']
  await page.goto(host + root)
  await checkView(page, root, 'planet')
  if (phone) await checkLayout(page, mobileControls)
  await switchTo('continent')
  await page.waitForSelector('.hero-regions button:visible')
  assert.equal(await page.locator('.hero-gl').isHidden(), true)
  if (phone) await checkLayout(page, mobileControls)
  await search.fill('史莱姆')
  await page.waitForSelector(result)
  checkUrl(page.url(), root, { v: 'continent', q: '史莱姆' }, '#hero')
  await switchTo('planet')
  assert.equal(await search.inputValue(), '史莱姆')
  await page.waitForSelector('.hero-subjects button')
  checkUrl(page.url(), root, { v: 'planet', q: '史莱姆' }, '#hero')
  await search.fill('')
  await search.press('Enter')
  checkUrl(page.url(), root, { v: 'planet', q: null, cell: null }, '#hero')

  await page.locator('.dice').click()
  const random = await readCard(page)
  checkUrl(page.url(), root, { v: 'planet', cell: random.cell }, '#hero')
  await page.locator('.hero-card [data-act=close]').click()
  await page.locator('.hero-card').waitFor({ state: 'hidden' })
  const color = '#ff4d6d'
  await search.fill(color)
  await search.press('Enter')
  const colored = await readCard(page)
  assert.equal(await page.locator('.hero-status .sw').evaluate((el) => getComputedStyle(el).backgroundColor), 'rgb(255, 77, 109)')
  checkUrl(page.url(), root, { v: 'planet', q: color, cell: colored.cell }, '#hero')
  if (!phone) await openTool(page, root, color, colored)

  // 123 is inside the square grid but outside the populated colour disc.
  const deepLink = (q, cell) => host + root + '?' + new URLSearchParams({ v: 'continent', q, cell }) + '#hero'
  await page.goto(deepLink('词', '123'))
  await checkView(page, root, 'continent')
  assert.equal(await search.inputValue(), '词')
  assert.equal(await page.locator('.hero-card').isHidden(), true)
  checkUrl(page.url(), root, { v: 'continent', q: '词', cell: null }, '#hero')

  await page.goto(deepLink('史莱姆', random.cell))
  await checkView(page, root, 'continent')
  assert.deepEqual(await readCard(page), random)
  const state = { v: 'continent', q: '史莱姆', cell: random.cell }
  checkUrl(page.url(), root, state, '#hero')
  await page.locator(`.lang-switch [data-locale="${locale(other)}"]`).click()
  await checkView(page, other, 'continent')
  checkUrl(page.url(), other, state, '#hero')
  assert.equal(await search.inputValue(), state.q)
  assert.deepEqual(await readCard(page), random)
  await page.locator('.hero-card [data-act=close]').click()
  if (phone) await page.locator('.hero-drawer[aria-expanded=false]').click()
  await page.waitForSelector(result)
  await openTool(page, other, state.q)
  if (phone)
    await checkLayout(page, ['#views [data-world=planet]', '#views [data-world=continent]', '#model-settings', '#saved', '#sound', '#language', '#find'])
}

let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?.trim().replace(/^"(.*)"$/, '$1') || undefined,
    args: ['--enable-unsafe-swiftshader'],
  })
  for (const phone of [false, true]) {
    const root = phone ? '/en/' : '/'
    const page = await browser.newPage({
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: phone,
      hasTouch: phone,
      reducedMotion: phone ? 'reduce' : 'no-preference',
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(30000)
    await page.context().route(/^https?:\/\//, (route) => (new URL(route.request().url()).origin === host ? route.continue() : route.abort()))
    await page.context().routeWebSocket(/.*/, (socket) => socket.close())
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    await checkHome(page, root, phone)
    // The home language switch above persists its choice even for subsequent visits to /.
    await checkOutro(page, phone ? '/' : '/en/')
    assert.deepEqual(errors, [])
    console.log(`${phone ? 'Mobile' : 'Desktop'} passed: ${root} view switching, sprite links, language, search examples and scene kits.`)
    await page.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
