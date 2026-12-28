import { build } from 'esbuild'
import { chmod, copyFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import pkg from './package.json' with { type: 'json' }
import listing from './server.json' with { type: 'json' }

assert.equal(listing.name, pkg.mcpName)
assert.equal(listing.version, pkg.version)
assert.equal(listing.packages[0].version, pkg.version)
assert.equal(listing.packages[0].identifier, pkg.name)

const outfile = pkg.bin[pkg.name]
const result = await build({
  entryPoints: ['server.mjs'],
  outfile,
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  packages: 'external',
  metafile: true,
  // The optional CLI encoder and its WASM runtime are not part of this server.
  external: ['../src/semantic/encoder.ts'],
})
for (const output of Object.values(result.metafile.outputs)) {
  for (const { path } of output.imports) {
    assert.ok(path.startsWith('node:') || Object.keys(pkg.dependencies).some(dep => path === dep || path.startsWith(dep + '/')), path)
  }
}
await chmod(outfile, 0o755)
await copyFile('../LICENSE', 'dist/LICENSE')
