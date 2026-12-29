// Verify every pixel of the installed catalog against the source tiles.
// Ignores RGB values under fully transparent pixels, which are not rendered.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { readFileSync as read } from 'node:fs'
const sharp = createRequire(resolve('cli/package.json'))('sharp')
const root = 'public/atlas'
const data = read(join(process.argv[2] || '.local/aseprite/package', 'atlas.dat'))
assert.equal(data.toString('ascii', 0, 8), 'PXAT0001')
const head = 12 + data.readUInt32LE(8)
const meta = JSON.parse(data.subarray(12, head))
const { side, count, l2 } = JSON.parse(read(join(root, 'meta.json')))
assert.equal(meta.fullCount ?? meta.count,count)
const { generation } = JSON.parse(read(join(root, 'semantic/search/manifest.json')))
assert.equal(meta.generation, generation)
const masks=read(join(root, 'semantic/styles/labels.bin'))
const start = head + meta.words.length * 256
const tiles = new Map()
const ids = new Uint8Array(count)
let pos = start
for (const [subject,[,,size]] of meta.subjects.entries()) {
  for (let i=0; i<size;i++,pos+=18) {
    const id = data.readUIntLE(pos+4,3), cell = data.readUIntLE(pos+7,3)
    assert(id<count && !ids[id] && cell<side**2)
    ids[id]=1
    assert.equal(data.readUIntLE(pos+10,3),masks.readUInt32LE(4*id))
    const x=cell%side,y=Math.floor(cell/side)
    const key=Math.floor(x/l2.cells)+'_'+Math.floor(y/l2.cells)
    if (!tiles.has(key)) tiles.set(key,[])
    tiles.get(key).push([id,subject,x%l2.cells,y%l2.cells,data.readUInt32LE(pos)])
  }
}
assert.equal((pos-start)/18,meta.count)
let checked=0
for (const [key,entries] of tiles) {
  const tile=await sharp(join(root,'l2',key+'.webp')).ensureAlpha().raw().toBuffer()
  const captions=JSON.parse(read(join(root,'cap',key+'.json')))
  for(const [id,subject,x,y,offset] of entries){
    const cap=captions[y*l2.cells+x]
    assert(cap[0]===id && cap[1]===subject)
    const n=data[offset], pixels=offset+1+4*n
    assert(offset>=pos && pixels+(n?256:1024)<=data.length)
    for(let k=0;k<256;k++){
      const color=n?data[pixels+k]:0
      const actual=n?(color?data.readUInt32LE(offset+1+4*(color-1)):0):data.readUInt32LE(pixels+4*k)
      const original=tile.readUInt32LE(((16*y+(k>>4))*l2.cells*16+x*16+(k&15))*4)
      if((original>>>24?original:0)!==(actual>>>24?actual:0))throw Error('Pixel mismatch '+id+' / '+k)
    }
    checked++
  }
}
assert.equal(checked,meta.count)
console.log('Verified all', checked, 'sprite IDs, cells, style masks and', checked*256, 'visible RGBA/transparent positions')
