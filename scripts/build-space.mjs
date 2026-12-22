// Prepare a static Space in its own local directory. No remote writes.
import { createHash } from 'node:crypto'
import { access, copyFile, cp, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseHTML } from 'linkedom'
import { build } from 'vite'
import { applyMessages } from '../src/i18n/dom.ts'

const outDir = resolve('.local/semantic/space')
const external = process.env.VITE_ATLAS_BASE?.trim()
if (external && !/^https:\/\//.test(external)) throw new Error('Use an absolute HTTPS atlas URL for the Space')
const atlas = resolve('public/atlas')
const read = async (file) => JSON.parse(await readFile(resolve(atlas, file), 'utf8'))
const generation = external ? null : (await read('semantic/search/manifest.json')).generation
if (!external) {
  if (!/^v1-[a-f0-9]{12}$/.test(generation)) throw new Error('Unexpected search generation')
  const [map, index, styles] = await Promise.all(['map/meta.json', 'search/manifest.json', 'styles/metadata.json'].map((path) => read(`semantic/${path}`)))
  if (!map.layoutSha256 || map.layoutSha256 !== index.layoutSha256 || map.layoutSha256 !== styles.layoutSha256 || styles.generation !== generation)
    throw new Error('Build map, index and styles for the same color layout and generation')
  for (const file of ['meta.json', 'semantic/map/meta.json', 'semantic/map/tiles', `semantic/search/${generation}/words.bin`]) {
    await access(resolve(atlas, file))
  }
}

await build({
  configFile: false,
  define: {
    'import.meta.env.VITE_SPACE': JSON.stringify('1'),
    'import.meta.env.VITE_ATLAS_BASE': JSON.stringify(external || '/atlas'),
  },
  worker: { format: 'es' },
  build: {
    copyPublicDir: false,
    outDir,
    rollupOptions: { input: resolve('explore/index.html') },
  },
})
const source = resolve(outDir, 'explore/index.html')
const { document } = parseHTML(await readFile(source, 'utf8'))
applyMessages(document, 'en')
await writeFile(source, document.toString())
await rename(source, resolve(outDir, 'index.html'))
for (const path of ['fonts', 'logo.svg', 'favicon.svg', 'licenses']) await cp(resolve('public', path), resolve(outDir, path), { recursive: true })
await mkdir(resolve(outDir, 'data'), { recursive: true })
for (const name of ['crt', 'neon', 'cthulhu', 'dungeon', 'ocean', 'workshop']) {
  const path = `data/ch_${name}.png`
  await copyFile(resolve('public', path), resolve(outDir, path))
}
if (!external) {
  for (const path of [
    'meta.json',
    'cells.bin',
    'subjects.json',
    'cap',
    'l2',
    'semantic/map',
    'semantic/styles',
    'semantic/search/manifest.json',
    `semantic/search/${generation}`,
  ]) {
    await cp(resolve(atlas, path), resolve(outDir, 'atlas', path), { recursive: true, filter: (file) => !file.endsWith('.DS_Store') })
  }
}
const card = await readFile('hf/space/README.md', 'utf8')
await writeFile(resolve(outDir, 'README.md'), card.replaceAll('../../docs/figures/', '').replaceAll('../../docs/screenshots/en-explore.png', 'landscape.png'))
await copyFile('docs/screenshots/en-explore.png', resolve(outDir, 'landscape.png'))
await copyFile('LICENSE', resolve(outDir, 'LICENSE'))
const figure = 'search-results-en.svg'
const target = resolve(outDir, figure)
await copyFile(resolve('docs/figures', figure), target)
const checksum = createHash('sha256')
  .update(await readFile(target))
  .digest('hex')
await writeFile(`${target}.sha256`, `${checksum}  ${figure}\n`)
console.log(`Static Space ready at ${outDir} (${external || 'local assets'})`)
