// The canvas fallback font in Aseprite can scale CJK twice. Bake only the
// characters used in our UI and subject list at their native pixel size.
import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
const chars=new Set()
for(const path of ['aseprite/src/browser.lua','aseprite/src/panel.lua','aseprite/src/edit.lua','aseprite/src/swap.lua','src/i18n/messages/subjects.zh-CN.json']){
  for(const c of readFileSync(path,'utf8')) if(c.codePointAt(0)>=128)chars.add(c)
}
const font=readFileSync('public/fonts/fusion-pixel-zh.woff2').toString('base64')
const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined})
try {
  const page=await browser.newPage()
  const glyphs=await page.evaluate(async({chars,font})=>{
    const face=new FontFace('Atlas','url(data:font/woff2;base64,'+font+')')
    document.fonts.add(await face.load())
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=12
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    ctx.font='12px Atlas'
    ctx.textBaseline='top'
    return chars.map(c=>{
      ctx.clearRect(0,0,12,12)
      ctx.fillText(c,0,0)
      const {data}=ctx.getImageData(0,0,12,12)
      let pixels=''
      for(let y=0;y<12;y++){
        let bits=0
        for(let x=0;x<12;x++)if(data[(y*12+x)*4+3]>=95)bits|=1<<x
        pixels+=bits.toString(16).padStart(3,'0')
      }
      return '  ["'+c+'"]="'+pixels+'",'
    })
  },{chars:[...chars].sort(),font})
  writeFileSync('.local/aseprite/package/glyphs.lua','-- Pixel Atlas glyph subset. See OFL-fusion-pixel.txt.\nreturn {\n'+glyphs.join('\n')+'\n}\n')
  console.log(glyphs.length,'glyphs')
} finally {await browser.close()}
