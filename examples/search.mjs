import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'

const cli = join(import.meta.dirname, '../cli/pixel-atlas.mjs')

function main() {
  const { positionals, values: { base, limit, out } } = parseArgs({
    allowPositionals: true,
    options: { base: { type: 'string' }, limit: { type: 'string', default: '5' }, out: { type: 'string' } },
  })
  const query = positionals[0]?.trim()
  if (!query || positionals.length !== 1 || (out !== undefined && !/\.png$/i.test(out))) {
    throw new Error('Usage: node examples/search.mjs QUERY [--limit N] [--base PATH] [--out FILE.png]')
  }

  function run(command, ...args) {
    const options = base === undefined ? [] : ['--base=' + base]
    return JSON.parse(execFileSync(process.execPath, [cli, command, ...options, ...args], { encoding: 'utf8' }))
  }

  const hits = run('search', '--limit=' + limit, '--', query)
  const url = 'https://pixelatlas.org/explore/?q=' + encodeURIComponent(query)
  let first = null
  if (hits.length) {
    const cell = String(hits[0].cell)
    if (out) {
      const dir = mkdtempSync(join(tmpdir(), 'pixel-atlas-'))
      try {
        const png = join(dir, 'first.png')
        first = run('get', cell, '--out', png)
        mkdirSync(dirname(out), { recursive: true })
        writeFileSync(out, readFileSync(png), { flag: 'wx' })
        first.output = out
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    } else {
      first = run('get', cell)
    }
  }
  console.log(JSON.stringify({ url, hits, first }, null, 2))
}

try {
  main()
} catch (error) {
  if (!error.stderr?.length) console.error(error.message)
  process.exitCode = 1
}
