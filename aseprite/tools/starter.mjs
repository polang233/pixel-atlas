// Keep every subject, the exact website examples and the full-catalog keys
// used by favorites. Select visually varied, highly ranked sprites offline.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const dir = resolve(import.meta.dirname, '../../.local/aseprite')
const data = readFileSync(dir + '/package/atlas.dat')
const examples = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../src/data/aseprite-tray.json')))
const start = 12 + data.readUInt32LE(8)
const meta = JSON.parse(data.subarray(12, start))
const base = start + meta.words.length * 256
const pins = new Map(examples.map(({ id }, n) => [id, n]))
const order = []
const groups = []
let cursor = 0
for (const [name, zh, size] of meta.subjects) {
  const pinned = [], diverse = [], rest = [], colors = new Set()
  for (let i = 0; i < size; i++) {
    const index = cursor++
    const pos = base + index * 18
    const id = data.readUIntLE(pos + 4, 3)
    const bucket = (data[pos+13] >> 6) * 16 + (data[pos+14] >> 6) * 4 + (data[pos+15] >> 6)
    if (pins.has(id)) pinned.push({ index, rank: pins.get(id) })
    else if (!colors.has(bucket)) diverse.push(index)
    else rest.push(index)
    colors.add(bucket)
  }
  pinned.sort((a,b) => a.rank - b.rank)
  const selected = [...pinned.map(p => p.index), ...diverse, ...rest].slice(0, pinned.length ? 72 : 8)
  groups.push([name,zh,selected.length,cursor-size+1])
  order.push(...selected)
}
assert.equal(cursor, meta.count)
assert.equal(new Set(order).size, order.length)
const header = Buffer.from(JSON.stringify({ ...meta, fullCount:meta.count, count:order.length, subjects:groups }))
const prefix = Buffer.from(data.subarray(0,12))
prefix.writeUInt32LE(header.length,8)
const vectors = data.subarray(start,base)
const keys = Buffer.alloc(order.length * 3)
const index = Buffer.alloc(order.length * 18)
const payload = []
let offset = prefix.length + header.length + vectors.length + index.length + keys.length
for (const [i, id] of order.entries()) {
  const pos = base + id * 18
  const from = data.readUInt32LE(pos)
  const n = data[from]
  const bytes = data.subarray(from, from + 1 + (n ? n * 4 + 256 : 1024))
  data.copy(index,i*18,pos,pos+18)
  index.writeUInt32LE(offset,i*18)
  keys.writeUIntLE(id+1,i*3,3)
  pins.delete(data.readUIntLE(pos+4,3))
  payload.push(bytes)
  offset += bytes.length
}
assert.equal(pins.size,0)
mkdirSync(dir+'/starter',{recursive:true})
writeFileSync(dir+'/starter/atlas.dat',Buffer.concat([prefix,header,vectors,index,keys,...payload]))
console.log({starter:order.length,subjects:groups.length,bytes:offset})
