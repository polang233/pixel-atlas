// Browser smoke test against a local production build with a real atlas.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { englishExamples, exploreEn, exploreZh } from '../src/i18n/messages/explore.ts'

const space = process.argv.includes('--space')
const server = await preview({
  configFile: false,
  build: { outDir: space ? '.local/semantic/space' : 'dist' },
  preview: { host: '127.0.0.1', port: 0, open: false },
})
const host = `http://127.0.0.1:${server.httpServer.address().port}`
let browser
const shownMatch = '#results:not([hidden]):not([inert]) #matches button:first-child canvas'
const indexAssets = /\/atlas\/semantic\/search\//
const subjectsAsset = /\/atlas\/subjects\.json$/

async function localOnly(page) {
  await page.context().route(/^https?:\/\//, (route) => (new URL(route.request().url()).origin === host ? route.continue() : route.abort()))
  await page.context().routeWebSocket(/.*/, (socket) => socket.close())
}

async function checkWorldLinks(page, en, query, cell) {
  for (const view of ['planet', 'continent']) {
    const nav = page.locator(`#views [data-world=${view}]`)
    const url = new URL(await nav.evaluate((el) => el.href))
    assert.equal(url.origin, space ? 'https://pixelatlas.org' : host)
    assert.equal(url.pathname, en ? '/en/' : '/')
    assert.equal(url.hash, '#hero')
    assert.equal(url.searchParams.get('v'), view)
    assert.equal(url.searchParams.get('q'), query)
    assert.equal(url.searchParams.get('cell'), cell)
    assert.equal(await page.locator(`#detail #${view}`).evaluate((el) => el.href), url.href)
  }
}

function waitForMethod(page, method) {
  return page.waitForFunction((label) => {
    const retrieval = document.querySelector('#retrieval')
    return !retrieval.hidden && retrieval.textContent === label && !document.querySelector('#results').inert
  }, method)
}

try {
  // The language of a page must not depend on JavaScript. The Space has a single page, in Chinese.
  for (const [path, lang, copy] of space
    ? [['/', 'zh-CN', exploreZh]]
    : [
        ['/explore/', 'zh-CN', exploreZh],
        ['/en/explore/', 'en', exploreEn],
      ]) {
    const html = await (await fetch(host + path)).text()
    assert.match(html, new RegExp(`<html[^>]* lang="${lang}"`))
    assert.ok(html.includes(`placeholder="${copy['explore.placeholder']}"`), `${path} is not prerendered in ${lang}`)
  }
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?.trim().replace(/^"(.*)"$/, '$1') || undefined,
    args: ['--enable-unsafe-swiftshader'],
  })
  for (const phone of [false, true]) {
    const page = await browser.newPage({
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 },
      isMobile: phone,
      hasTouch: phone,
      reducedMotion: phone ? 'reduce' : 'no-preference',
      serviceWorkers: 'block',
    })
    page.setDefaultTimeout(30000)
    await localOnly(page)
    await page.addInitScript(() => {
      window.searchQueries = []
      const postMessage = Worker.prototype.postMessage
      Worker.prototype.postMessage = function (message, ...options) {
        if (message?.limit !== 0 && message?.base?.endsWith('/atlas/semantic/search')) window.searchQueries.push(message.query)
        return postMessage.call(this, message, ...options)
      }
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const en = phone
    const view = space ? (en ? '/?lang=en' : '/') : en ? '/en/explore/' : '/explore/'
    const copy = en ? exploreEn : exploreZh
    const selector = '#matches button:first-child'
    const first = page.locator(selector)
    const ready = async () => {
      await page.waitForSelector(shownMatch)
      const cell = await first.getAttribute('data-cell')
      assert.match(cell, /^\d+$/)
      return Number(cell)
    }
    await page.goto(host + view)
    await page.waitForSelector('#places button:visible')
    await checkWorldLinks(page, en, null, null)
    const canonical = en ? 'https://pixelatlas.org/en/explore/' : 'https://pixelatlas.org/explore/'
    assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), canonical)
    assert.equal(await page.locator('meta[property="og:url"]').getAttribute('content'), canonical)
    assert.equal(await page.locator('meta[property="og:title"]').getAttribute('content'), copy['explore.title'])
    assert.equal(await page.locator('meta[property="og:description"]').getAttribute('content'), copy['explore.description'])
    assert.equal(await page.locator('html').getAttribute('lang'), en ? 'en' : 'zh-CN')
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), phone ? 390 : 1440)
    const searchInput = page.locator('input[name=q]')
    assert.equal(await page.locator('#mode').inputValue(), 'precise')
    const english = page.locator('#samples button[lang=en]')
    assert.equal(await english.count(), en ? 0 : englishExamples.length)
    if (!en) {
      await english.first().click()
      await ready()
      assert.equal(new URL(page.url()).searchParams.get('q'), englishExamples[0])
      assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
      await page.locator('#clear').click()
      await page.waitForSelector('#places button:visible')
    }
    const districts = page.waitForResponse((r) => r.url().includes('/semantic/map/districts/') && r.ok())
    for (let i = 0; i < (phone ? 4 : 3); i++) await page.locator('[data-zoom="1"]').click()
    await districts
    await page.locator('[data-zoom="0"]').click()
    await page.waitForSelector('#places button:visible')

    // Force worker coverage, including the second query for slime. Both languages share a cache.
    await page.route('**/quick/**/*.json', (route) => route.fulfill({ status: 404 }))
    const params = new URLSearchParams({ q: 'slime', mode: 'explore' })
    if (space && en) params.set('lang', 'en')
    await page.goto(`${host}${view.split('?')[0]}?${params}`)
    assert.equal(await page.locator('#mode').inputValue(), 'explore')
    await waitForMethod(page, copy['explore.methodVocabulary'])
    await ready()
    const visibleSubjects = () =>
      page.locator('#matches button').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label').split(' · ')[0]))
    const diverseSubjects = new Set(await visibleSubjects())
    assert.ok(diverseSubjects.size > 1, 'Explore should return more than one subject for slime')
    await page.locator('#mode').selectOption('precise')
    await waitForMethod(page, copy['explore.methodExact'])
    await ready()
    assert.deepEqual(new Set(await visibleSubjects()), new Set([en ? 'slime' : '史莱姆']))
    assert.equal(new URL(page.url()).searchParams.has('mode'), false)
    await page.locator('#clear').click()
    await page.waitForSelector('#places button:visible')
    await page.locator('#samples button').first().click()
    const cell = await ready()
    await first.click()
    await page.waitForSelector('#detail[open]')
    const id = Number((await page.locator('#location').textContent()).split('#').pop())
    const checksum = () => page.locator('#detail canvas').evaluate((el) => el.toDataURL())
    const expected = await checksum()
    assert.ok(id >= 0 && id < 1409404)
    assert.equal(await first.locator('canvas').evaluate((el) => el.toDataURL()), expected)
    assert.equal(new URL(await page.locator('#planet').evaluate((el) => el.href)).searchParams.get('cell'), String(cell))
    await checkWorldLinks(page, en, await searchInput.inputValue(), String(cell))
    await page.locator('#similar').click()
    assert.notEqual(await ready(), cell)
    assert.equal(new URL(page.url()).searchParams.get('similar'), String(cell))
    await first.click()
    await page.locator('#pin').click()
    await ready()
    const subject = new URL(page.url()).searchParams.get('subject')
    assert.ok(subject)
    await page.locator('#style').selectOption('cyberpunk')
    await ready()
    assert.equal(new URL(page.url()).searchParams.get('subject'), subject)
    let release
    const held = new Promise((resolve) => {
      release = resolve
    })
    const captions = /\/atlas\/cap\/[^/]+\.json$/
    await page.route(captions, async (route) => {
      await held
      await route.fallback()
    })
    const download = page.waitForEvent('download')
    try {
      await page.locator('#export').click()
      await page.locator('#next').click()
      assert.equal(await page.locator('#export').isDisabled(), true)
    } finally {
      release()
    }
    const archive = await readFile(await (await download).path())
    await page.unroute(captions)
    assert.equal(archive.readUInt32LE(0), 0x04034b50)
    assert.ok(archive.includes(Buffer.from('manifest.json')))
    const secondHeader = 30 + archive.readUInt16LE(26) + archive.readUInt32LE(18)
    assert.equal(archive.readUInt32LE(secondHeader), 0x04034b50)
    const offset = secondHeader + 30 + archive.readUInt16LE(secondHeader + 26)
    const meta = JSON.parse(archive.subarray(offset, offset + archive.readUInt32LE(secondHeader + 18)).toString())
    assert.ok(meta.sprites.length > 0 && meta.sprites.every((s) => s.subject === subject))
    await page.locator('#clear').click()
    await page.waitForSelector('#places button:visible')
    await page.locator('#samples button').last().click()
    await ready()
    assert.equal(new URL(page.url()).searchParams.get('kit'), '1')
    assert.equal(await page.locator('#groups button').count(), 6)
    const byCategory = page.locator('#groups button').nth(2)
    await byCategory.click()
    assert.equal(await byCategory.getAttribute('aria-pressed'), 'true')
    assert.ok((await page.locator('#matches button').count()) <= 20)
    await page.locator('#kit').click()
    await ready()
    assert.equal(new URL(page.url()).searchParams.get('kit'), null)
    await searchInput.fill('𠮷')
    await page.waitForSelector('#results[hidden] #matches:empty', { state: 'attached' })
    await searchInput.fill('dragon')
    await ready()
    assert.match(await first.getAttribute('aria-label'), /^(dragon|龙) · \d+$/)
    await page.evaluate(() => {
      window.searchQueries.length = 0
    })
    await searchInput.fill('史莱姆')
    await searchInput.press('Enter')
    await page.waitForFunction(() => document.activeElement !== document.querySelector('input[name=q]'))
    await ready()
    assert.equal(new URL(page.url()).searchParams.get('q'), '史莱姆')
    assert.deepEqual(new Set(await visibleSubjects()), new Set([en ? 'slime' : '史莱姆']))
    assert.deepEqual(new Set(await page.evaluate(() => window.searchQueries)), new Set(['史莱姆']))
    await page.unroute('**/quick/**/*.json')
    await page.locator('#language').click()
    await page.waitForFunction((before) => document.documentElement.lang !== before, en ? 'en' : 'zh-CN')
    await ready()
    assert.equal(await page.locator('[name=q]').inputValue(), '史莱姆')
    assert.equal(new URL(page.url()).searchParams.get('lang'), space && !en ? 'en' : null)
    await first.click()
    await page.waitForSelector('#detail[open]')
    const target = await checksum()
    await checkWorldLinks(page, !en, '史莱姆', await first.getAttribute('data-cell'))
    const tiles = page.waitForResponse((r) => r.url().includes('/semantic/map/tiles/') && r.ok())
    await page.locator('#locate').click()
    await tiles
    await page.waitForTimeout(750)
    const [x, y] = await page.locator('#world').evaluate((el) => [el.width / 2, el.height / 2 + (el.width < 760 ? 10 : -7)])
    await page.mouse.click(x, y)
    await page.waitForSelector('#detail[open]')
    assert.equal(await checksum(), target)
    if (!space) {
      const url = await page.locator('#workshop').evaluate((el) => el.href)
      const planet = await page.locator('#planet').evaluate((el) => el.href)
      await page.goto(planet)
      await page.waitForSelector('body.is-ready .ch-hero.is-active')
      await page.waitForSelector('.hero-card:not([hidden])')
      await page.waitForFunction((src) => document.querySelector('.hero-card canvas')?.toDataURL() === src, target)
      await page.goto(url)
      await page.waitForSelector('.ch-cocreate.is-active')
      await page.waitForSelector('.ch-workshop canvas:visible')
      if (!phone) await page.setViewportSize({ width: 1366, height: 768 })
      await page.goto(`${host}/en/#outro`)
      await page.waitForSelector('.ch-outro.is-active')
      assert.equal(await page.locator('.outro-guide a[href="/en/explore/"]').count(), 1)
      for (const [id, example] of [
        ['skill', /slimes\.png/],
        ['model', /pipeline\/training\/infer\.py .*--precision int8/],
        ['cli', /node cli\/pixel-atlas\.mjs search "slime" --limit 12/],
      ]) {
        await page.locator(`[data-guide=${id}]`).click()
        assert.equal(await page.locator(`[data-guide-panel=${id}]`).isVisible(), true)
        assert.equal(await page.locator(`[data-guide=${id}]`).getAttribute('aria-pressed'), 'true')
        assert.match(await page.locator(`[data-guide-panel=${id}]`).innerText(), example)
        if (!phone) {
          assert.ok(await page.locator('.outro-box').evaluate((el) => el.scrollHeight <= el.clientHeight + 1), `Laptop panel overflow: ${id}`)
        }
      }
      await page.locator('[data-outro-format=zip]').click()
      assert.match(await page.locator('#outro-snippet').textContent(), /tokens\.npy/)
    }
    assert.deepEqual(errors, [])
    console.log(`${phone ? 'Mobile' : 'Desktop'} passed: cell ${cell}, original ID ${id}, ${meta.sprites.length} locked sprites exported.`)
    await page.close()
  }
  const offline = await browser.newPage({ serviceWorkers: 'block' })
  offline.setDefaultTimeout(30000)
  await localOnly(offline)
  await offline.route(indexAssets, (route) => route.abort('internetdisconnected'))
  await offline.route(subjectsAsset, (route) => route.abort('internetdisconnected'))
  // Explore mode exposes the limited subject fallback even when the query is an exact subject.
  // Links from when the Space opened in English still carry ?lang=zh.
  await offline.goto(`${host}${space ? '/?lang=zh&' : '/explore/?'}mode=explore`)
  await offline.locator('[name=q]').fill('slime')
  await offline.waitForSelector('#retry:visible')
  assert.equal(await offline.locator('#results').isHidden(), true)
  await offline.unroute(subjectsAsset)
  await offline.locator('#retry').click()
  await waitForMethod(offline, exploreZh['explore.methodFallback'])
  await offline.waitForSelector(shownMatch)
  assert.match(await offline.locator('#matches button').first().getAttribute('aria-label'), /^史莱姆 · \d+$/)
  await offline.waitForSelector('#retry:visible')
  await offline.unroute(indexAssets)
  await offline.locator('#retry').click()
  await waitForMethod(offline, exploreZh['explore.methodVocabulary'])
  await offline.waitForSelector(shownMatch)
  await offline.waitForSelector('#retry:visible', { state: 'hidden' })
  console.log('Offline index fallback and recovery passed.')
  await offline.close()

  // The Chinese page offers an English example at every size, without scrolling its row of examples.
  for (const [width, height] of [
    [360, 740],
    [390, 844],
    [600, 900],
    [844, 390],
    [1024, 768],
    [1280, 800],
  ]) {
    const page = await browser.newPage({ viewport: { width, height }, serviceWorkers: 'block' })
    await localOnly(page)
    await page.goto(host + (space ? '/' : '/explore/'))
    const example = page.locator('#samples button[lang=en]').first()
    await example.waitFor()
    await page.evaluate(() => document.fonts.ready.then(() => true))
    const box = await example.boundingBox()
    assert.ok(box.x >= 0 && box.x + box.width <= width, `Clipped English example at ${width}×${height}`)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    if (height > 520) assert.ok(await page.locator('#samples button').last().isVisible(), 'The scene kit is missing')
    // The map may still be loading.
    await page.context().unrouteAll({ behavior: 'ignoreErrors' })
    await page.close()
  }
  console.log('Bilingual examples passed.')

  const landscape = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
  })
  await localOnly(landscape)
  await landscape.goto(host + (space ? '/?lang=en' : '/en/explore/'))
  await landscape.locator('#model-settings').tap()
  await landscape.waitForSelector('#about[open] #choose-model:visible')
  await landscape.locator('#about [data-close]').tap()
  await landscape.waitForSelector('#about', { state: 'hidden' })
  console.log('Landscape model entry passed.')
  const images = /\/(?:atlas\/(?:l2|semantic\/search\/[^/]+\/previews)|quick\/[^/]+)\/[^/]+\.webp$/
  await landscape.route(images, (route) => route.abort('internetdisconnected'))
  await landscape.locator('[name=q]').fill('slime')
  const retryImage = landscape.locator('#matches button').first()
  await landscape.waitForSelector('#matches button:first-child:has-text("↻")')
  await landscape.unroute(images)
  await retryImage.tap()
  await landscape.waitForSelector(shownMatch)
  assert.match(await retryImage.getAttribute('aria-label'), /^slime · \d+$/)
  console.log('Thumbnail retry passed.')
} finally {
  await browser?.close()
  await server.close()
}
