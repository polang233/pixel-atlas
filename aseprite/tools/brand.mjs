// Use the same three pixel marks as the website without additional file prompts.
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const sharp = createRequire(resolve('cli/package.json'))('sharp')
const read = path => readFileSync(path,'utf8')
const gh = read('index.html').match(/class="gh-link".*?(<svg .*?<\/svg>)/)[1]
const marks = {
  atlas: [read('public/logo.svg'),32],
  github: [gh.replace('currentColor','#f6f4ef').replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '),12],
  hf: [read('src/assets/hugging-face.svg'),16],
}
let code = '-- Generated from the website SVGs. Coordinates are in native pixels.\nreturn {\n'
for (const [key,[svg,size]] of Object.entries(marks)) {
  const data = await sharp(Buffer.from(svg)).resize(size,size,{kernel:'nearest'}).ensureAlpha().raw().toBuffer()
  code += '  '+key+'={\n'
  for(let y=0;y<size;y++) for(let x=0;x<size;){
    const at = 4*(size*y+x)
    let w=1
    while(x+w<size && data.readUInt32BE(at+4*w)===data.readUInt32BE(at)) w++
    if(data[at+3]>=128) code += '    {'+[x,y,w,'0x'+data.toString('hex',at,at+3)].join(',')+'},\n'
    x+=w
  }
  code+='  },\n'
}
writeFileSync('.local/aseprite/package/brand.lua',code+'}\n')
