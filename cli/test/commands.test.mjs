import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, join, parse } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import sharp from 'sharp'
import { fixtureAssets, generation, manifestPath, searchPath } from './atlas-fixture.mjs'

const exec = promisify(execFile)
const root = fileURLToPath(new URL('../../', import.meta.url))
const executable = join(root, 'cli', 'pixel-atlas.mjs')
let work
let httpBase
let atlas
let server
const requests = []

before(async () => {
  const local = join(root, '.local')
  await mkdir(local, { recursive: true })
  work = await mkdtemp(join(local, 'cli-test-'))
  atlas = join(work, 'atlas with spaces 像素')
  const assets = await fixtureAssets()
  for (const [path, contents] of assets) {
    const target = join(atlas, path)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, contents)
  }

  server = createServer((request, response) => {
    const [, mode, path] = request.url.match(/^\/mirror\/(full|legacy|broken|invalid|unavailable)\/(.+)$/) ?? []
    requests.push(path)
    if (mode === 'unavailable' && path === manifestPath) {
      response.writeHead(503).end()
      return
    }
    if (mode === 'invalid' && path === manifestPath) {
      response.end('{}')
      return
    }
    const missing = (mode === 'legacy' && path === manifestPath) || (mode === 'broken' && path?.endsWith('words.bin'))
    const asset = missing ? undefined : assets.get(path)
    if (asset) response.end(asset)
    else response.writeHead(404).end()
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  httpBase = `http://127.0.0.1:${server.address().port}/mirror/`
})

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  if (work) await rm(work, { recursive: true, force: true })
})

function run(args, base = atlas) {
  return exec(process.execPath, [executable, ...args, '--base', base], { cwd: work, timeout: 20_000 })
}

async function json(args, base) {
  const { stdout, stderr } = await run(args, base)
  assert.equal(stderr, '')
  return JSON.parse(stdout)
}

async function fails(args, message, base) {
  await assert.rejects(run(args, base), (error) => {
    assert.equal(error.code, 1)
    assert.equal(error.stdout, '')
    assert.match(error.stderr, message)
    return true
  })
}

test('semantic queries accept English, Chinese, subject locks, and style-only search', async () => {
  const english = await json(['search', 'show me a slime', '--limit=3', '--json'])
  assert.equal(english[0].cell, 0)
  assert.ok(english.every((hit) => Number.isFinite(hit.score)))
  assert.deepEqual(await json(['search', '史莱姆', '--limit', '3'], pathToFileURL(atlas).href), english)
  assert.equal((await json(['search', '--style', 'SPACE', '--limit', '1']))[0].subject, 'satellite')
  const styled = await json(['search', 'slime', '--subject', ' Slime ', '--style', 'space', '--limit', '5'])
  assert.equal(styled.length, 3)
  assert.ok(styled.every((hit) => hit.subject === 'slime'))
  assert.notDeepEqual(styled, english)
  assert.deepEqual(await json(['search', '--subject', 'missing']), [])
  assert.deepEqual(await json(['search', 'zzzzunknownword']), [])
})

test('Windows drive-relative atlas paths resolve from the command working directory', { skip: process.platform !== 'win32' }, async () => {
  const drive = parse(work).root.slice(0, 2)
  assert.deepEqual(await json(['search', 'slime'], `${drive}atlas with spaces 像素`), await json(['search', 'slime']))
})

test('similar uses image vectors, omits its reference, and skips vocabulary without a style', async () => {
  requests.length = 0
  const hits = await json(['similar', '0', '--subject', 'slime', '--limit', '4'], `${httpBase}full/`)
  assert.deepEqual(
    hits.map(({ cell }) => cell),
    [1, 2],
  )
  assert.equal(requests.filter((path) => path === manifestPath).length, 1)
  assert.equal(requests.filter((path) => path === `${searchPath}/${generation}/shards/0.bin`).length, 1)
  assert.ok(!requests.some((path) => path.endsWith('words.bin')))
  const styled = await json(['similar', '0', '--style', 'space', '--limit', '1'])
  assert.notEqual(styled[0].cell, 0)
  assert.deepEqual(await json(['similar', '3']), [])
  await fails(['similar', '1024'], /outside/i)
})

test('old atlas fallback preserves subject and color filtering', async () => {
  const base = `${httpBase}legacy`
  const localBase = join(work, 'legacy-atlas')
  await mkdir(localBase)
  for (const path of ['meta.json', 'subjects.json', 'cells.bin', 'overview.png']) {
    await copyFile(join(atlas, path), join(localBase, path))
  }
  assert.equal((await json(['search', 'slime', '--limit', '1'], localBase))[0].cell, 0)
  assert.deepEqual(
    (await json(['search', 'red slime', '--limit', '2'], base)).map((hit) => hit.cell),
    [0, 1],
  )
  assert.deepEqual(await json(['search', 'blue slime'], base), [])
  assert.deepEqual(await json(['search', 'unrelated'], base), [])
  assert.equal((await json(['search', '史莱姆', '--limit', '1'], base))[0].subject, 'slime')
  await fails(['similar', '0'], /requires the semantic search index/i, base)
  await fails(['search', 'slime', '--style', 'space'], /requires the semantic search index/i, base)
  await fails(['search', 'slime', '--subject', 'slime'], /requires the semantic search index/i, base)
})

test('explicit local encoder rejects incomplete bundles before requesting the index', async () => {
  requests.length = 0
  const base = `${httpBase}full`
  await fails(['search', '史莱姆', '--encoder', work], /model.json|npm ci/, base)
  await fails(['search', '--style', 'space', '--encoder', work], /requires a text query/, base)
  await fails(['similar', '1', '--encoder', work], /unknown option/i, base)
  assert.deepEqual(requests, [])
})

test('broken or unavailable semantic assets report errors instead of falling back', async () => {
  await fails(['search', 'slime'], /words\.bin/i, `${httpBase}broken`)
  await fails(['search', 'slime'], /manifest/i, `${httpBase}invalid`)
  await fails(['search', 'slime'], /HTTP 503/i, `${httpBase}unavailable`)
})

test('get and sheet export exact sprite pixels and preserve metadata and rank order', async () => {
  const sprite = join(work, 'export folder 像素', 'sprite.png')
  const info = await json(['get', '0', '--out', sprite])
  assert.deepEqual(info, { cell: 0, id: 100, subject: 'slime', caption: 'Caption for cell 0', output: sprite })
  const spritePixels = await sharp(sprite).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  assert.deepEqual([spritePixels.info.width, spritePixels.info.height], [16, 16])
  assert.deepEqual([...spritePixels.data.subarray(0, 4)], [255, 0, 0, 255])

  requests.length = 0
  const sheet = join(work, 'sheet.png')
  const result = await json(['sheet', 'slime', '--out', sheet, '--limit', '4', '--columns', '3'], `${httpBase}full`)
  assert.deepEqual([result.width, result.height], [48, 32])
  assert.deepEqual(
    result.sprites.map(({ cell, x, y }) => [cell, x, y]),
    [
      [0, 0, 0],
      [1, 16, 0],
      [2, 32, 0],
      [17, 0, 16],
    ],
  )
  const { manifest, ...record } = result
  assert.deepEqual(JSON.parse(await readFile(manifest)), record)
  const pixels = await sharp(sheet).ensureAlpha().raw().toBuffer()
  assert.deepEqual(pixels.subarray(0, 16 * 4), spritePixels.data.subarray(0, 16 * 4))
  const offset = 16 * result.width * 4
  assert.deepEqual([...pixels.subarray(offset, offset + 4)], [0, 0, 255, 255])
  assert.deepEqual([...pixels.subarray(offset + 64, offset + 68)], [0, 0, 0, 0])
  for (const path of ['subjects.json', 'cap/0_0.json', 'cap/1_0.json', 'l2/0_0.webp', 'l2/1_0.webp']) {
    assert.equal(requests.filter((value) => value === path).length, 1, path)
  }
})

test('invalid arguments fail before asset access and unsafe bases are rejected', async () => {
  requests.length = 0
  const base = `${httpBase}full`
  await fails(['search', 'slime', '--limit', '0'], /--limit must be an integer/, base)
  await fails(['search', 'slime', '--limit', '2', '--limit', '3'], /only be specified once/, base)
  await fails(['search', 'slime', '--columns', '2'], /unknown option/i, base)
  await fails(['search', '--style=---'], /letter or number/, base)
  await fails(['get', '../0'], /cell must be an integer/, base)
  await fails(['get', '9007199254740992'], /cell must be an integer/, base)
  await fails(['get', '0', '--out', 'sprite.jpg'], /end in \.png/, base)
  await fails(['sheet', 'slime'], /requires --out/, base)
  await fails(['search', ''], /requires a query/, base)
  assert.deepEqual(requests, [])
  await fails(['search', 'slime'], /--base must be a directory/, 'ftp://example.invalid/atlas')
  await fails(['search', 'slime'], /--base must be a directory/, 'https://example.invalid/atlas?token=secret')
  await fails(['get', '3'], /No sprite at cell 3/)
  await fails(['get', '1024'], /Cell outside atlas/)
  await fails(['search', 'slime', '--style', 'made up'], /Unknown search style/i)
})

test('a sheet with no matches leaves existing output files intact', async () => {
  const image = join(work, 'keep.png')
  const manifest = join(work, 'keep.json')
  await Promise.all([writeFile(image, 'existing image'), writeFile(manifest, 'existing manifest')])
  await fails(['sheet', 'zzzzunknownword', '--out', image], /No matching sprites/)
  assert.equal(await readFile(image, 'utf8'), 'existing image')
  assert.equal(await readFile(manifest, 'utf8'), 'existing manifest')
})
