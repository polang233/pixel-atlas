// Prepare a static Space in its own local directory. No remote writes.
import { createHash } from 'node:crypto'
import { access, copyFile, cp, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseHTML } from 'linkedom'
import { build } from 'vite'
import { applyMessages } from '../src/i18n/dom.ts'
import { quickConfig } from './quick-config.mjs'
import { injectQuickStart } from './quick-start.mjs'

const outDir = resolve('.local/semantic/space')
const external = process.env.VITE_ATLAS_BASE?.trim()
if (external && !/^https:\/\//.test(external)) throw new Error('Use an absolute HTTPS atlas URL for the Space')

// The lite Space reads its large semantic assets from this dataset commit. Pin the revision, generation and local file digests together.
const lite = process.env.PIXEL_ATLAS_SPACE_LITE === '1'
const remote = 'https://huggingface.co/datasets/polang233/pixel-atlas-bilingual/resolve/fd3ddd76ef0f890a91b92d15cbfdfafaaa0ade50/atlas'
const remoteGeneration = 'v1-f5da1fbf889d'
const remoteIndexDigest = 'd0421c8ac3914a0b3ce986d03fec6f98bd04cc9ba67c85079e51f23eeda54350'
if (lite && external) throw new Error('Use either PIXEL_ATLAS_SPACE_LITE or VITE_ATLAS_BASE')
// Optional precomputed results from scripts/build-quick.mjs, served by the Space itself.
const quick = process.env.VITE_QUICK_BASE?.trim()
if (quick && external) throw new Error('VITE_QUICK_BASE needs local atlas assets to verify its generation')
const mapFiles = ['grid.bin', 'grid.bin.gzip', 'meta.json', 'overview.png', 'regions.bin', 'regions.bin.gzip', 'samples.json', 'samples.webp']
// Keep the search files in step with the list in src/semantic/engine/search.worker.ts.
const searchFiles = ['words.json', 'words.bin', 'centroids.bin', 'locks']
const liteFiles = [
  ...mapFiles.map((file) => `semantic/map/${file}`),
  'semantic/search/manifest.json',
  ...searchFiles.map((file) => `semantic/search/${remoteGeneration}/${file}`),
]
const atlas = resolve('public/atlas')
const read = async (file) => JSON.parse(await readFile(resolve(atlas, file), 'utf8'))
const generation = external ? null : (await read('semantic/search/manifest.json')).generation
if (!external) {
  if (!/^v1-[a-f0-9]{12}$/.test(generation)) throw new Error('Unexpected search generation')
  const [map, index, styles] = await Promise.all(['map/meta.json', 'search/manifest.json', 'styles/metadata.json'].map((path) => read(`semantic/${path}`)))
  if (!map.layoutSha256 || map.layoutSha256 !== index.layoutSha256 || map.layoutSha256 !== styles.layoutSha256 || styles.generation !== generation)
    throw new Error('Build map, index and styles for the same color layout and generation')
  if (lite && generation !== remoteGeneration) throw new Error(`The lite Space needs local assets of generation ${remoteGeneration}, found ${generation}`)
  // Each lock file covers 64 subjects.
  const locks = Array.from({ length: Math.ceil(index.subjects.length / 64) }, (_, i) => `semantic/search/${generation}/locks/${i}.json`)
  const semantic = lite
    ? [...liteFiles.filter((name) => !name.endsWith('/locks')), ...locks]
    : ['semantic/map/meta.json', 'semantic/map/tiles', `semantic/search/${generation}/words.bin`]
  for (const file of ['meta.json', ...semantic]) {
    await access(resolve(atlas, file))
  }
  if (lite) {
    // A matching color layout alone cannot establish that the map and its remote tiles agree.
    const digest = createHash('sha256')
    for (const file of semantic.sort()) {
      const hash = createHash('sha256')
        .update(await readFile(resolve(atlas, file)))
        .digest('hex')
      digest.update(`${hash}  ${file}\n`)
    }
    if (digest.digest('hex') !== remoteIndexDigest) throw new Error('The bundled map or search index differs from the pinned dataset')
  }
}

await build({
  configFile: false,
  define: {
    'import.meta.env.VITE_SPACE': JSON.stringify('1'),
    'import.meta.env.VITE_ATLAS_BASE': JSON.stringify(external || '/atlas'),
    'import.meta.env.VITE_SPACE_REMOTE_BASE': JSON.stringify(lite ? remote : ''),
    ...quickConfig(quick),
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
// The Space opens in Chinese. ?lang=en switches in the browser.
applyMessages(document, 'zh-CN')
await writeFile(source, injectQuickStart(document.toString(), quick))
await rename(source, resolve(outDir, 'index.html'))
for (const path of ['fonts', 'logo.svg', 'favicon.svg', 'licenses']) await cp(resolve('public', path), resolve(outDir, path), { recursive: true })
await mkdir(resolve(outDir, 'data'), { recursive: true })
for (const name of ['crt', 'neon', 'cthulhu', 'dungeon', 'ocean', 'workshop']) {
  const path = `data/ch_${name}.png`
  await copyFile(resolve('public', path), resolve(outDir, path))
}
if (!external) {
  const semantic = lite ? liteFiles : ['semantic/map', 'semantic/styles', 'semantic/search/manifest.json', `semantic/search/${generation}`]
  for (const path of ['meta.json', 'cells.bin', 'subjects.json', 'cap', 'l2', ...semantic]) {
    await cp(resolve(atlas, path), resolve(outDir, 'atlas', path), { recursive: true, filter: (file) => !file.endsWith('.DS_Store') })
  }
}
if (quick) {
  const path = `quick/${generation}`
  await cp(resolve('public', path), resolve(outDir, path), { recursive: true, filter: (file) => !file.endsWith('.DS_Store') })
}
let card = await readFile('hf/space/README.md', 'utf8')
const examples = 'docs/figures/search-examples.png'
try {
  await copyFile(examples, resolve(outDir, 'search-examples.png'))
} catch (error) {
  if (error.code !== 'ENOENT') throw error
  card = card
    .split('\n')
    .filter((line) => !line.includes(`](../../${examples})`))
    .join('\n')
}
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
console.log(`Static Space ready at ${outDir} (${external || (lite ? `lite, remote assets from ${remote}` : 'local assets')})`)
