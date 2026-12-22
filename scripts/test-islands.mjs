// Run against a production build with local atlas assets. Use --space for Space alone.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { glide } from '../src/semantic/camera.ts'
import { emergence, islandOf, settle } from '../src/semantic/lands.ts'

// The layout and camera rules need no browser.
{
  const from = { x: 200, y: 300, z: 0.4 },
    to = { x: 1700, y: 900, z: 40 }
  const { at, duration } = glide(from, to, 1000)
  for (const key of ['x', 'y', 'z']) assert.ok(Math.abs(at(0)[key] - from[key]) < 1e-6, `Flight starts away from ${key}`)
  assert.deepEqual(at(1), to)
  assert.ok(duration <= 950)
  for (let i = 0; i <= 40; i++) assert.ok(Object.values(at(i / 40)).every(Number.isFinite))
  assert.deepEqual(glide(to, to, 1000).at(1), to)
  assert.ok(Object.values(glide(to, to, 1000).at(0.5)).every(Number.isFinite))

  const frame = { left: 0, top: 0, right: 390, bottom: 500 }
  const reserved = { left: 330, top: 260, right: 390, bottom: 500 }
  const boxes = settle(
    [100, 130, 150, 360, 380].map((x) => ({ x, y: x > 300 ? 300 : 200, rx: 45, ry: 14 })),
    frame,
    [reserved],
  )
  boxes.forEach((a, i) => {
    assert.ok(a.x - a.rx >= -0.1 && a.x + a.rx <= 390.1 && a.y - a.ry >= -0.1 && a.y + a.ry <= 500.1, 'Label left the frame')
    assert.ok(a.x + a.rx <= reserved.left + 0.1 || a.y + a.ry <= reserved.top + 0.1, 'Label covers the controls')
    for (const b of boxes.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= a.rx + b.rx - 0.1 || Math.abs(a.y - b.y) >= a.ry + b.ry - 0.1, 'Labels overlap')
  })

  // A fixed pseudo-random scatter, so that a failure can be repeated.
  let seed = 7
  const random = () => {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  const xs = Array.from({ length: 600 }, () => random() * 1200)
  const ys = xs.map(() => random() * 800)
  const large = 12
  const levels = emergence(xs, ys, large)
  let previous = 0
  for (const scale of [0.2, 0.4, 1, 2]) {
    const shown = xs.map((_, i) => i).filter((i) => levels[i] <= scale)
    assert.ok(shown.length >= previous, 'Sprites disappeared while zooming in')
    previous = shown.length
    for (const i of shown)
      for (const j of shown) {
        if (j >= i) break
        const gap = i < large ? 32 : j < large ? 24 : 16
        assert.ok(Math.max(Math.abs(xs[i] - xs[j]), Math.abs(ys[i] - ys[j])) * scale >= gap - 0.01, 'Sprites overlap')
      }
  }
  assert.ok(previous > 100)
  // Sprites near a shore are held back until they no longer hang over it.
  const least = xs.map((_, i) => (i % 3 ? 0 : 1.5))
  assert.ok(
    emergence(xs, ys, large, 16, least).every((level, i) => level >= least[i]),
    'A sprite appeared too early',
  )
}

const space = process.argv.includes('--space')
const server = await preview({
  configFile: false,
  build: { outDir: space ? '.local/semantic/space' : 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
})
const host = `http://127.0.0.1:${server.httpServer.address().port}`

async function overview(page, islands) {
  await islands.nth(4).waitFor()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const labels = await islands.evaluateAll((buttons) => {
    const boxes = buttons.map((b) => b.getBoundingClientRect())
    return buttons.map((b, i) => {
      const { left, top, right, bottom } = boxes[i]
      const name = b.querySelector('.place-name')?.textContent.trim()
      if (!name || left < -1 || top < -1 || right > innerWidth + 1 || bottom > innerHeight + 1) throw Error(`Clipped or empty island: ${name}`)
      if (boxes.slice(0, i).some((r) => left < r.right && top < r.bottom && right > r.left && bottom > r.top)) throw Error(`Overlap: ${name}`)
      if (!b.contains(document.elementFromPoint((left + right) / 2, (top + bottom) / 2))) throw Error(`Covered: ${name}`)
      return name
    })
  })
  assert.equal(labels.length, 5)
  assert.equal(new Set(labels).size, 5)
}

async function searchRegion(page, region, home) {
  await region.click()
  const result = page.locator(home ? '.hero-tray button:first-child canvas' : '#results:not([inert]) #matches button:first-child canvas')
  await result.waitFor()
  assert.ok((await page.locator(home ? '.hero-search input' : 'input[name=q]').inputValue()).trim())
  return result
}

async function locate(page, result, home, map) {
  const expected = await result.evaluate((canvas) => {
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
    return pixels.some((v, i) => i % 4 === 3 && v) ? canvas.toDataURL() : null
  })
  assert.ok(expected, 'Blank search result')
  await result.click()
  const image = page.locator(home ? '.hero-card canvas' : '#detail[open] canvas')
  if (home) await page.locator('.hero-card .meta b').waitFor()
  await image.waitFor()
  assert.equal(await image.evaluate((canvas) => canvas.toDataURL()), expected)
  if (home) return
  const cell = new URL(page.url()).searchParams.get('cell')
  assert.match(cell, /^\d+$/)
  await page.locator('#locate').click()
  await image.waitFor({ state: 'hidden' })
  // Reduced motion completes the flight on the next frame. Enter inspects the map centre.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())))
  await page.locator(map).press('Enter')
  await image.waitFor()
  assert.equal(new URL(page.url()).searchParams.get('cell'), cell)
  assert.equal(await image.evaluate((canvas) => canvas.toDataURL()), expected)
}

const cursor = (page, map) => page.locator(map).evaluate((el) => el.style.cursor)

/** Try points outwards from the middle of the free area until the map answers the pointer with this cursor. */
async function seek(page, home, map, wanted, message) {
  const [x, y] = await page.evaluate(
    (selector) => {
      const area = document.querySelector(selector).getBoundingClientRect()
      return [area.left + area.width / 2, area.top + area.height / 2]
    },
    home ? '.hero-regions' : map,
  )
  for (let r = 0; r <= 180; r += 20)
    for (let i = 0; i < (r ? 12 : 1); i++) {
      const spot = [Math.round(x + r * Math.cos((i * Math.PI) / 6)), Math.round(y + r * Math.sin((i * Math.PI) / 6))]
      const free = await page.evaluate(([selector, at]) => document.elementFromPoint(...at) === document.querySelector(selector), [map, spot])
      if (!free) continue
      await page.mouse.move(...spot)
      await page.waitForTimeout(50)
      if ((await cursor(page, map)) === wanted) return spot
    }
  assert.fail(message)
}

/**
 * On the opening map, a click or tap on a sprite opens the very sprite drawn there,
 * and one on the bare ground beside it still enters the continent.
 */
async function openDrawn(page, home, map, touch) {
  const press = (spot) => (touch ? page.touchscreen.tap(...spot) : page.mouse.click(...spot))
  const card = home ? '.hero-card:not([hidden])' : '#detail[open]'
  const reset = async () => {
    if (await page.locator(map + '.near').count()) await page.locator(home ? '[data-zoom=view]' : '[data-zoom="0"]').click()
    await page.locator(map + ':not(.near)').waitFor()
    await page.locator('button[data-island="4"]:visible').waitFor()
    // Sprites fade back in around the names.
    await page.waitForTimeout(400)
  }
  // The opening sprites spread out from the centre.
  await page.waitForTimeout(1000)
  const spot = await seek(page, home, map, 'pointer', 'No sprite on the opening map can be opened')
  await page.waitForTimeout(250)
  // The sprite under the pointer is drawn on top of everything else, so all of it is in this patch.
  const patch = await page.locator(map).evaluate((el, [x, y]) => {
    const rect = el.getBoundingClientRect()
    return [...el.getContext('2d').getImageData(Math.floor(x - rect.left) - 36, Math.floor(y - rect.top) - 36, 73, 73).data]
  }, spot)
  if (touch)
    await page.evaluate(() => {
      window.strayClicks = []
      window.addEventListener('click', (e) => window.strayClicks.push(e.target.outerHTML.slice(0, 120)), true)
    })
  await press(spot)
  await page.locator(home ? `${card} .meta b` : `${card} canvas`).waitFor()
  if (touch) {
    // The card may open right under the finger. The same tap must not go on to press anything in it.
    await page.waitForTimeout(500)
    assert.deepEqual(await page.evaluate(() => window.strayClicks), [], 'One tap also clicked what it opened')
    assert.ok(await page.locator(card).isVisible(), 'The card did not stay open')
  }
  assert.match(new URL(page.url()).searchParams.get('cell'), /^\d+$/)
  const sprite = await page.locator(`${card} canvas`).evaluate((el) => [...el.getContext('2d').getImageData(0, 0, 16, 16).data])
  const opaque = Array.from({ length: 256 }, (_, i) => i).filter((i) => sprite[i * 4 + 3] === 255)
  assert.ok(opaque.length, 'The opened sprite is blank')
  let best = 0
  for (const scale of [1, 2])
    for (let top = 36 - 17 * scale; top <= 36 + scale; top++)
      for (let left = 36 - 17 * scale; left <= 36 + scale; left++) {
        const same = opaque.filter((i) => {
          const at = ((top + Math.floor(i / 16) * scale) * 73 + left + (i % 16) * scale) * 4
          return [0, 1, 2].every((c) => Math.abs(patch[at + c] - sprite[i * 4 + c]) <= 24)
        })
        best = Math.max(best, same.length / opaque.length)
      }
  assert.ok(best >= 0.85, `Opened a different sprite from the one drawn: ${Math.round(best * 100)}% alike`)
  // A second, separate tap works as usual.
  const close = page.locator(home ? '.hero-card [data-act=close]' : '#detail [data-close]')
  await (touch ? close.tap() : close.click())
  await page.locator(card).waitFor({ state: 'hidden' })
  // Home flies to the sprite's place. Explore opens it over the map, which stays where it was.
  if (home) await page.locator(map + '.near').waitFor()
  else assert.equal(await page.locator(map + '.near').count(), 0, 'The map moved behind the dialog')
  await reset()

  await press(await seek(page, home, map, 'zoom-in', 'No ground on the opening map can be entered'))
  await page.locator('.place-crumb button').first().waitFor()
  assert.equal(await page.locator(card).count(), 0, 'Bare ground opened a sprite')
  await reset()
}

/** Point at real land, then go from continent to region to sprite with clicks on the map alone. */
async function drill(page, home, map) {
  const canvas = page.locator(map)
  // A small patch of land has no foam in it, so only the highlight can change its brightness.
  const brightness = (spot) =>
    canvas.evaluate((el, [x, y]) => {
      const rect = el.getBoundingClientRect()
      const { data } = el.getContext('2d').getImageData(x - rect.left - 4, y - rect.top - 4, 9, 9)
      return data.reduce((sum, v, i) => (i % 4 === 3 ? sum : sum + v), 0)
    }, spot)
  // The name of a continent stands on its southern shore, so its land is a little way up, between the sprites.
  const name = await page.locator('button[data-island="2"]').boundingBox()
  let land
  for (let up = 24; up < 200 && !land; up += 5) {
    const spot = [name.x + name.width / 2, name.y - up]
    await page.mouse.move(...spot)
    await page.waitForTimeout(60)
    if ((await cursor(page, map)) === 'zoom-in' && (await page.locator('.place-hint').isVisible())) land = spot
  }
  assert.ok(land, 'No region answers the pointer')
  assert.ok((await page.locator('.place-hint').textContent()).trim())
  assert.equal(await page.locator('button[data-island][data-lit=true]').count(), 1)
  await page.waitForTimeout(500)
  const lit = await brightness(land)
  await page.mouse.move(name.x + name.width / 2, name.y + name.height / 2)
  await page.locator('.place-hint').waitFor({ state: 'hidden' })
  await page.waitForTimeout(500)
  assert.notEqual(await brightness(land), lit, 'The region is not highlighted')

  await page.mouse.click(...land)
  await page.locator('.place-crumb button').first().waitFor()
  await page.waitForTimeout(1200)
  const ground = await seek(page, home, map, 'zoom-in', 'No region to enter')
  const sprites = page.waitForResponse((r) => r.url().includes('/semantic/map/districts/') && r.ok())
  await page.mouse.click(...ground)
  await sprites
  await page.waitForTimeout(1200)
  assert.equal(await page.locator('button[data-region]:visible').count(), 0, 'Region names cover the sprites')
  await page.mouse.click(...(await seek(page, home, map, 'pointer', 'No sprite to open')))
  await page.locator(home ? '.hero-card:not([hidden]) .meta b' : '#detail[open] canvas').waitFor()
  assert.match(new URL(page.url()).searchParams.get('cell'), /^\d+$/)
  await page.locator(home ? '.hero-card [data-act=close]' : '#detail [data-close]').click()
  await page.locator('.place-crumb button').first().click()
  await page.locator(map + ':not(.near)').waitFor()
  await page.locator('button[data-island="4"]:visible').waitFor()
}

async function check(browser, home, width, height) {
  const portrait = width < height
  const mobile = width < 1000
  const root = portrait ? '/' : '/en/'
  const path = space ? (portrait ? '/?lang=zh' : '/') : home ? root : root + 'explore/'
  console.log(`Checking ${path} at ${width}×${height}`)
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: portrait ? 'reduce' : 'no-preference',
    serviceWorkers: 'block',
  })
  page.setDefaultTimeout(30000)
  await page.context().route(/^https?:\/\//, (route) => (new URL(route.request().url()).origin === host ? route.continue() : route.abort()))
  await page.context().routeWebSocket(/.*/, (socket) => socket.close())
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  if (home)
    await page.addInitScript(() => {
      window.glContexts = new Set()
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        const context = getContext.call(this, type, ...args)
        if (context && type.includes('webgl')) window.glContexts.add(context)
        return context
      }
    })
  // The whole tour of the desktop explore page is muted. Not one sound may start.
  const muted = !home && !mobile
  if (muted)
    await page.addInitScript(() => {
      localStorage.setItem('pixel-atlas:sound', 'off')
      window.soundsStarted = 0
      for (const node of [OscillatorNode, AudioBufferSourceNode]) {
        const start = node.prototype.start
        node.prototype.start = function (...args) {
          window.soundsStarted++
          return start.apply(this, args)
        }
      }
    })
  await page.goto(host + path)
  let baseline
  if (home) {
    await page.waitForSelector('body.is-ready .ch-hero.is-active .hero-gl')
    await page.waitForFunction(() => window.glContexts.size > 0)
    baseline = await page.evaluate(() => window.glContexts.size)
    if (mobile) {
      const cancelled = await page.locator('.hero-gl').evaluate((el) => !el.dispatchEvent(new TouchEvent('touchend', { cancelable: true })))
      assert.ok(cancelled, 'A tap on the planet can also click the card it opens')
    }
    await page.locator('.hero-switch [data-world=continent]').click()
  }
  const map = home ? '.hero-world canvas' : '#world'
  await page.locator(map + '[data-terrain]').waitFor()
  assert.equal(await page.locator(map).getAttribute('data-terrain'), 'continent', 'Unexpected terrain fallback')
  const islands = page.locator('button[data-island]:visible')
  await overview(page, islands)
  if (home && width > 820 && height <= 520) {
    for (const selector of ['.hero-search input', '.hero-panel .explore-link']) {
      const reachable = await page.locator(selector).evaluate((el) => {
        const b = el.getBoundingClientRect()
        return b.width > 0 && b.height > 0 && el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2))
      })
      assert.ok(reachable, `Unreachable landscape control: ${selector}`)
    }
  }
  const regions = await page.locator('button[data-region]').evaluateAll((buttons) => buttons.map((b) => Number(b.dataset.region)))
  assert.equal(await page.locator('html').getAttribute('lang'), portrait ? 'zh-CN' : 'en')
  const painted = (selector) => {
    const canvas = document.querySelector(selector)
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data
    return new Uint32Array(pixels.buffer).some((p, _i, data) => p !== data[0])
  }
  await page.waitForFunction(painted, map)
  await openDrawn(page, home, map, mobile)
  if (!mobile) await drill(page, home, map)
  for (let i = 0; i < 5; i++) {
    const island = page.locator(`button[data-island="${i}"]`)
    const members = regions.filter((id) => islandOf(id) === i).map((id) => `button[data-region="${id}"]:visible`)
    assert.ok(members.length, `No regions for island ${i}`)
    const region = page.locator(members.join(',')).first()
    if (i === 0 && !mobile) await island.press('Enter')
    else await island.click()
    await page.locator(map + '.near:focus').waitFor()
    await region.click({ trial: true })
    await page.waitForFunction(painted, map)
    if (!home && portrait && i === 0) {
      const result = await searchRegion(page, region, home)
      await page.locator('#clear').click()
      await result.waitFor({ state: 'hidden' })
      assert.equal(await page.locator('input[name=q]').inputValue(), '')
    }
    if (i === 4 && (home ? !mobile : portrait)) await locate(page, await searchRegion(page, region, home), home, map)
    else {
      await page.locator(home ? '[data-zoom=view]' : '[data-zoom="0"]').click()
      await page.locator(map + ':not(.near)').waitFor()
      await islands.nth(4).waitFor()
    }
  }
  if (home) assert.equal(await page.evaluate(() => window.glContexts.size), baseline, 'Continent created another WebGL context')
  if (muted) assert.equal(await page.evaluate(() => window.soundsStarted), 0, 'A muted page made a sound')
  assert.deepEqual(errors, [])
  await page.close()
}

let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?.trim().replace(/^"(.*)"$/, '$1') || undefined,
    args: ['--enable-unsafe-swiftshader'],
  })
  for (const home of space ? [false] : [true, false]) {
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
      [844, 390],
    ])
      await check(browser, home, width, height)
  }
  console.log('Island navigation passed.')
} finally {
  await browser?.close()
  await server.close()
}
