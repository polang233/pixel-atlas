import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fixtureAssets } from '../cli/test/atlas-fixture.mjs'

for (const [runtime, script] of [
  [process.execPath, 'search.mjs'],
  [process.platform === 'win32' ? 'python' : 'python3', 'search.py'],
]) {
  test(script, async (t) => {
    const cwd = mkdtempSync(join(tmpdir(), 'atlas-smoke-'))
    t.after(() => rmSync(cwd, { recursive: true, force: true }))
    const base = 'atlas 像素'
    for (const [name, data] of await fixtureAssets()) {
      const path = join(cwd, base, name)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, data)
    }
    function search(...args) {
      return JSON.parse(execFileSync(runtime, [join(import.meta.dirname, script), '--base', base, '--limit', '2', ...args],
        { cwd, stdio: 'pipe', encoding: 'utf8', timeout: 20000 }))
    }

    const en = search('show me a slime')
    const out = 'images/first 图.png'
    const path = join(cwd, out)
    const zh = search('史莱姆', '--out', out)
    assert.equal(new URL(zh.url).searchParams.get('q'), '史莱姆')
    assert.equal(en.hits.length, 2)
    assert.deepEqual(zh.hits, en.hits)
    assert.equal(en.first.cell, 0)
    assert.equal(en.first.id, 100)
    assert.deepEqual(zh.first, { ...en.first, output: out })
    assert.equal(readFileSync(path).subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
    writeFileSync(path, 'keep')
    assert.throws(() => search('slime', '--out', out), /EEXIST|Errno 17/i)
    assert.equal(readFileSync(path, 'utf8'), 'keep')
    const empty = search('zzzzunknownword', '--out', 'empty.png')
    assert.deepEqual(empty.hits, [])
    assert.equal(empty.first, null)
    assert.ok(!existsSync(join(cwd, 'empty.png')))
  })
}
