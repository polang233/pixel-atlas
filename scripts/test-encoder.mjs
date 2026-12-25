// Compare the built browser worker with exported Python embeddings, using only local files.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { encodeQuery } from '../cli/semantic-search.mjs'
import { exploreEn as copy } from '../src/i18n/messages/explore.ts'

const args = process.argv.slice(2)
const space = args.includes('--space')
const modelKindOption = args.find((arg) => arg.startsWith('--expect-model='))
const expectedKind = modelKindOption?.split('=')[1]
const [dir, reference, precision = 'int8', extra] = args.filter((arg) => arg !== '--space' && arg !== modelKindOption)
if (
  !dir ||
  !reference ||
  extra ||
  !['int8', 'fp32'].includes(precision) ||
  (modelKindOption && (precision !== 'int8' || !['v3', 'custom'].includes(expectedKind)))
) {
  throw new Error('Usage: node scripts/test-encoder.mjs <bundle> <inference.json> [int8|fp32] [--space] [--expect-model=v3|custom]')
}
const expected = JSON.parse(await readFile(reference, 'utf8')).embeddings
// Preserve the inputs used by existing Python references and synthetic fixtures.
const queries = ['glowing mushroom', '蓝色史莱姆']
assert.equal(expected?.length, queries.length, 'Expected the English and Chinese parity vectors in that order')
for (const vector of expected) {
  assert.ok(Array.isArray(vector) && vector.length === 256 && vector.every(Number.isFinite), 'Invalid Python embedding')
  assert.ok(Math.abs(Math.hypot(...vector) - 1) < 0.001, 'Expected a normalized Python embedding')
}

const outDir = space ? '.local/semantic/space' : 'dist'
const assets = await readdir(resolve(outDir, 'assets'))
const workerFile = assets.find((file) => /^encoder\.worker-.*\.js$/.test(file))
assert.ok(workerFile, 'Build the selected site or Space before checking the encoder.')
const hasAtlas = existsSync(resolve(outDir, 'atlas/semantic/search/manifest.json'))
assert.ok(!expectedKind || hasAtlas, 'Model UI checks require a build with the local semantic atlas.')

const metadataFiles = ['model.json', 'tokenizer.json', 'tokenizer_config.json', 'config.json']
const bundleFiles = [...metadataFiles, `model.${precision}.onnx`]
const modelFiles = new Set([...metadataFiles, 'model.int8.onnx', 'model.fp32.onnx'])
const server = await preview({
  configFile: false,
  build: { outDir },
  preview: { host: '127.0.0.1', port: 0, open: false },
})
const host = `http://127.0.0.1:${server.httpServer.address().port}`
const description = 'A tiny glowing mushroom grows beneath a mossy log beside a quiet forest path'
const shownCards = '#results:not([hidden]):not([inert]) #matches button[data-cell]'
let browser

async function verifySearch(page, method) {
  await page.waitForFunction(
    (label) => {
      const retrieval = document.querySelector('#retrieval')
      return !retrieval.hidden && retrieval.textContent === label && !document.querySelector('#results').inert
    },
    method,
    { timeout: 150000 },
  )
  await page.waitForSelector(`${shownCards}:first-child canvas`)
  return page.locator(shownCards).evaluateAll((buttons) => buttons.map((button) => button.dataset.cell))
}

try {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE?.trim().replace(/^"(.*)"$/, '$1') || undefined,
    args: ['--enable-unsafe-swiftshader'],
  })
  const context = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' })
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  const unexpected = []
  const errors = []
  page.on('pageerror', () => errors.push('Uncaught browser error'))
  await context.route(/^https?:\/\//, (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const requestsModelFile = modelFiles.has(url.pathname.split('/').at(-1))
    const sendsQuery = !request.isNavigationRequest() && (url.search || /mossy(?:%20|\+|_|-)*log/i.test(url.pathname))
    if (url.origin !== host || request.method() !== 'GET' || request.postDataBuffer() || requestsModelFile || sendsQuery) {
      unexpected.push('Unexpected HTTP request')
      return route.abort()
    }
    return route.continue()
  })
  await context.routeWebSocket(/.*/, (socket) => {
    unexpected.push('Unexpected WebSocket connection')
    return socket.close()
  })

  const harness = `${host}/encoder-test`
  await page.route(harness, (route) =>
    route.fulfill({
      body: '<!doctype html><title>Encoder check</title><input type="file" multiple>',
      contentType: 'text/html',
    }),
  )
  await page.goto(harness)
  await page.locator('input').setInputFiles(bundleFiles.map((name) => resolve(dir, name)))
  const actual = await page.evaluate(
    async ({ file, queries }) => {
      const worker = new Worker(`/assets/${file}`, { type: 'module' })
      const files = Array.from(document.querySelector('input').files, (entry) =>
        entry.name === 'model.fp32.onnx' ? new File([entry], 'model.int8.onnx') : entry,
      )
      const embeddings = []
      try {
        for (const [index, text] of queries.entries()) {
          const response = await new Promise((ok, fail) => {
            const timeout = setTimeout(() => fail(new Error('Encoder timed out')), 120000)
            worker.onerror = () => {
              clearTimeout(timeout)
              fail(new Error('Encoder worker failed'))
            }
            worker.onmessage = ({ data }) => {
              if (data.seq !== index + 1) return
              clearTimeout(timeout)
              ok(data)
            }
            worker.postMessage({ seq: index + 1, files: index === 0 ? files : undefined, text })
          })
          if (response.error || !response.vector) throw new Error('Encoder rejected bundle')
          embeddings.push([...response.vector])
        }
        return embeddings
      } finally {
        worker.terminate()
      }
    },
    { file: workerFile, queries },
  )
  assert.equal(actual.length, expected.length)
  for (const [i, embedding] of actual.entries()) {
    assert.equal(embedding.length, 256)
    assert.ok(Math.abs(Math.hypot(...embedding) - 1) < 0.001)
    const dot = embedding.reduce((sum, x, j) => sum + x * expected[i][j], 0)
    console.log(`${precision} · query ${i + 1} · browser/Python cosine ${dot.toFixed(7)}`)
    assert.ok(dot >= (precision === 'fp32' ? 0.9999 : 0.99))
    if (precision === 'int8') {
      const cli = await encodeQuery(dir, queries[i])
      const parity = embedding.reduce((sum, x, j) => sum + x * cli[j], 0)
      console.log(`INT8 · query ${i + 1} · browser/CLI cosine ${parity.toFixed(7)}`)
      assert.ok(parity >= 0.9999)
    }
  }

  if (precision === 'int8' && hasAtlas) {
    await page.goto(host + (space ? '/?lang=en' : '/en/explore/'))
    const input = page.locator('input[name=q]')
    const about = page.locator('#about')
    const picker = about.locator('#model-files')
    const unload = about.locator('#unload-model')
    const open = () => page.locator('#credits').click()
    const close = () => about.locator('[data-close]').click()
    const submit = async (query) => {
      await input.fill(query)
      await input.press('Enter')
    }
    const waitForState = (labels) =>
      page.waitForFunction((accepted) => accepted.includes(document.querySelector('#model-state').textContent.trim()), labels, { timeout: 150000 })

    await submit(description)
    const vocabulary = await verifySearch(page, copy['explore.methodVocabulary'])
    assert.ok(vocabulary.length > 0)

    await open()
    await picker.setInputFiles(metadataFiles.map((name) => resolve(dir, name)))
    await waitForState([copy['explore.invalid']])
    assert.equal(await unload.isHidden(), true)
    await picker.setInputFiles(bundleFiles.map((name) => resolve(dir, name)))
    await unload.waitFor({ state: 'visible', timeout: 150000 })
    const modelStates = {
      v3: copy['explore.modelV3'],
      custom: copy['explore.modelCustom'],
    }
    const modelState = (await about.locator('#model-info').textContent()).trim()
    if (expectedKind) assert.equal(modelState, modelStates[expectedKind])
    else assert.ok(Object.values(modelStates).includes(modelState), '#model-info must identify the loaded model')
    await close()

    // A whole subject must still take the exact path with the model loaded.
    await submit('slime')
    await verifySearch(page, copy['explore.methodExact'])
    const labels = await page.locator(shownCards).evaluateAll((cards) => cards.map((card) => card.getAttribute('aria-label')))
    assert.ok(labels.length > 0 && labels.every((label) => /^slime · \d+$/.test(label)))

    await submit(description)
    const modelResults = await verifySearch(page, copy['explore.methodModel'])
    assert.ok(modelResults.length > 0)
    assert.equal(new URL(page.url()).searchParams.get('q'), description)

    await open()
    await unload.click()
    await unload.waitFor({ state: 'hidden' })
    // While the dialog is open, the replacement results are staged for explicit application.
    await page.locator('#apply-results:visible').waitFor()
    await close()
    await page.locator('#apply-results:visible').click()
    assert.deepEqual(await verifySearch(page, copy['explore.methodVocabulary']), vocabulary)
    await open()
    assert.equal(await unload.isHidden(), true)
    await close()
    console.log('Local model validation, exact search priority, model results and unload passed.')
  } else {
    console.log('Model UI checks require INT8 and a build with the local semantic atlas.')
  }

  assert.deepEqual(errors, [])
  assert.deepEqual(unexpected, [])
  console.log('No model file requests, query requests, uploads or external connections observed.')
} finally {
  await browser?.close()
  await server.close()
}
