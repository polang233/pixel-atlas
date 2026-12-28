import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { fixtureAssets } from '../../cli/test/atlas-fixture.mjs'

const client = new Client({ name: 'pixel-atlas-tests', version: '1' })
let work
before(async () => {
  work = await mkdtemp(join(tmpdir(), 'atlas mcp-'))
  const base = join(work, '地图')
  for (const [name, body] of await fixtureAssets()) {
    const path = join(base, name)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, body)
  }
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [process.env.PIXEL_ATLAS_TEST_SERVER || fileURLToPath(new URL('../server.mjs', import.meta.url))],
    env: { PIXEL_ATLAS_BASE: base }, cwd: work,
  }))
})
after(async () => {
  await client.close()
  if (work) await rm(work, { force: true, recursive: true })
})
const call = (op, args) => client.callTool({ name: 'pixel_atlas_' + op, arguments: args })

test('advertises four read-only tools over stdio', async () => {
  const { tools } = await client.listTools()
  assert.deepEqual(tools.map(t => t.name).sort(), ['get','search','sheet','similar'].map(s => 'pixel_atlas_' + s))
  assert.ok(tools.every(t => t.annotations.readOnlyHint && !t.inputSchema.additionalProperties))
})

test('Chinese and English agree, filtering works and mirrors have no public links', async () => {
  const zh = await call('search', { query: '史莱姆', limit: 2 })
  const en = await call('search', { query: 'slime', limit: 2 })
  assert.deepEqual(zh.structuredContent, en.structuredContent)
  const { hits } = JSON.parse(zh.content[0].text)
  assert.equal(hits.length, 2)
  assert.equal(hits[0].cell, 0)
  assert.equal(hits[0].url, undefined)
  assert.equal(zh.structuredContent.url, undefined)
  const matches = await call('similar', { cell: 0, subject: 'slime' })
  assert.deepEqual(matches.structuredContent.hits.map(h => h.cell), [1, 2])
  assert.deepEqual((await call('search', { query: 'zzzzunknownword' })).structuredContent.hits, [])
})

function pngSize(result) {
  const png = result.content[1]
  assert.equal(png.mimeType, 'image/png')
  const bytes = Buffer.from(png.data, 'base64')
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG')
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)]
}

test('returns original PNG and ordered multi-tile sheet without writing files', async () => {
  const single = await call('get', { cell: 0 })
  assert.deepEqual(pngSize(single), [16, 16])
  assert.equal(single.structuredContent.id, 100)
  const sheet = await call('sheet', { cells: [17, 0, 1], columns: 2 })
  assert.deepEqual(pngSize(sheet), [32, 32])
  assert.deepEqual(sheet.structuredContent.sprites.map(({cell,x,y}) => [cell,x,y]), [[17,0,0],[0,16,0],[1,0,16]])
  assert.deepEqual(await readdir(work), ['地图'])
})

test('rejects path overrides, invalid cells and excessive requests, then recovers', async () => {
  for (const [op,args] of [
    ['search',{query:'test',base:'file:///'}], ['get',{cell:0,out:'unexpected.png'}],
    ['sheet',{cells:[]}], ['sheet',{cells:Array(25).fill(0)}], ['get',{cell:1024}],
    ['search',{query:' '}], ['search',{query:'slime',limit:25}],
  ]) assert.equal((await call(op,args)).isError, true)
  assert.equal((await call('get', { cell: 0 })).structuredContent.cell, 0)
})
