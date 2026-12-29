// Build one seekable file. Opening 1,452 separate WebP tiles would prompt for
// file access during a search, and would also churn the document list.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, openSync, writeSync, closeSync, renameSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const sharp = createRequire(join(root, 'cli/package.json'))('sharp')
const atlas = resolve(root, 'public/atlas')
const read = (file) => readFileSync(resolve(atlas, file))
const json = (file) => JSON.parse(read(file))
const { side, count, l2 } = json('meta.json')
const subjects = json('subjects.json')
const names = json('../../src/i18n/messages/subjects.zh-CN.json')
const { generation, layoutSha256, dimension } = json('semantic/search/manifest.json')
const style = json('semantic/styles/metadata.json')
assert.equal(style.generation, generation)
assert.equal(style.layoutSha256, layoutSha256)
assert.equal(style.order, 'original-dataset-id')
assert.equal(style.count, count)
assert.equal(dimension, 256)
assert.equal(l2.px, 16)
const masks = read('semantic/styles/labels.bin')
const { words, aliases } = json(`semantic/search/${generation}/words.json`)
const vectors = read(`semantic/search/${generation}/words.bin`).subarray(0, words.length * dimension)
assert.equal(vectors.length, words.length * dimension)
const meta = Buffer.from(JSON.stringify({
  count, generation, styles: style.styles, words, aliases,
  subjects: subjects.map(([name, size]) => {
    assert(names[name])
    return [name, names[name], size]
  }),
}))
const header = Buffer.alloc(12)
header.write('PXAT0001')
header.writeUInt32LE(meta.length, 8)
const indexBase = header.length + meta.length + vectors.length
const recordSize = 18
const index = Buffer.alloc(count * recordSize)
const seen = Buffer.alloc(count)
const order = subjects.map(() => [])
const dir = resolve(root, '.local/aseprite/package')
mkdirSync(dir, { recursive: true })
const temp = join(dir, 'atlas.part')
const fd = openSync(temp, 'w')
function write(bytes, offset) {
  for (let n = 0; n < bytes.length;) {
    n += writeSync(fd, bytes, n, bytes.length - n, offset + n)
  }
}
write(header, 0)
write(meta, header.length)
write(vectors, header.length + meta.length)
let cursor = indexBase + index.length
let done = 0
const tiles = readdirSync(join(atlas, 'l2')).filter(n => /^\d+_\d+\.webp$/.test(n)).sort()
const grid = l2.cells
const stride = grid * 16
const colors = new Map()
const blocks = new Uint8Array(16)
const pixels = Buffer.alloc(256)
const payload = Buffer.alloc(grid * grid * 1280)
for (const name of tiles) {
  const key = name.slice(0, -5)
  const [tx, ty] = key.split('_').map(Number)
  const entries = json(`cap/${key}.json`)
  const {data,info} = await sharp(read('l2/' + name)).ensureAlpha().raw().toBuffer({resolveWithObject:true})
  assert(info.width === stride && info.height === stride && info.channels === 4)
  let pos = 0
  for (let j = 0; j < entries.length; j++) {
    if (!entries[j]) continue
    const [id, subject] = entries[j]
    assert(id >= 0 && id < count && !seen[id])
    seen[id] = 1
    const x = j % grid, y = Math.floor(j / grid)
    const cell = (ty * grid + y) * side + tx * grid + x
    const at = done * recordSize
    index.writeUInt32LE(cursor + pos, at)
    index.writeUIntLE(id, at+4, 3)
    index.writeUIntLE(cell, at+7, 3)
    index.writeUIntLE(masks.readUInt32LE(4*id), at+10, 3)
    // Local palettes retain exact unpremultiplied RGBA, including partial alpha.
    const start = pos++
    colors.clear()
    blocks.fill(0)
    let r=0,g=0,b=0,weight=0, area=0, chroma=0, hi=0, lo=255
    for (let k=0; k<256; k++) {
      const p=4*((y*16+(k>>4))*stride+x*16+(k&15))
      if (!data[p+3]) { pixels[k]=0; continue }
      const color=data.readUInt32LE(p)
      if (!colors.has(color)) {
        colors.set(color,colors.size+1)
        payload.writeUInt32LE(color,pos)
        pos+=4
      }
      pixels[k]=colors.get(color)
      const max=Math.max(data[p],data[p+1],data[p+2])
      const min=Math.min(data[p],data[p+1],data[p+2])
      const w=(max-min+24)*(max+8)
      r+=data[p]*w;g+=data[p+1]*w;b+=data[p+2]*w;weight+=w
      hi=Math.max(hi,max);lo=Math.min(lo,min);chroma+=max-min;area++
      blocks[(k>>6)*4+((k&15)>>2)]++
    }
    if (colors.size>255 || !colors.size) {
      payload[start]=0
      pos=start+1
      for(let row=0;row<16;row++){
        const p=4*((y*16+row)*stride+x*16)
        pos+=data.copy(payload,pos,p,p+64)
      }
    } else {
      payload[start]=colors.size
      pos+=pixels.copy(payload,pos)
    }
    index[at+13]=Math.round(r/weight);index[at+14]=Math.round(g/weight);index[at+15]=Math.round(b/weight)
    let shape=0
    for (let k=0;k<16;k++) if(blocks[k]>=6)shape|=1<<k
    index.writeUInt16LE(shape,at+16)
    const quality=chroma/Math.max(area,1)*0.45+(hi-lo)*0.27-Math.abs(area-144)*0.44+Math.min(28,colors.size)
    order[subject].push({at,quality})
    done++
  }
  write(payload.subarray(0,pos),cursor)
  cursor+=pos
  if (done%100000<grid*grid) console.log('Sprites:',done)
}
assert.equal(done,count)
let offset=0
for(let i=0;i<order.length;i++){
  const group=order[i]
  assert.equal(group.length,subjects[i][1])
  const buf=Buffer.alloc(recordSize*group.length)
  group.sort((a,b)=>b.quality-a.quality).forEach(({at},j)=>index.copy(buf,j*recordSize,at,at+recordSize))
  write(buf,indexBase+offset)
  offset+=buf.length
}
closeSync(fd)
renameSync(temp,join(dir,'atlas.dat'))
console.log({generation,subjects:subjects.length,done,bytes:cursor})
