// Verify the full bilingual vocabulary, names displayed in the UI and CLI query parity.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import labels from '../src/i18n/messages/subjects.zh-CN.json' with { type: 'json' }
import { subjectTerms, translateQuery, zhLabel } from '../src/search-zh.ts'
import { makeVocabulary, normalizeTerm, textQuery } from '../src/semantic/engine/query.ts'

const index = process.argv[2] || 'public/atlas/semantic/search'
const manifest = JSON.parse(await readFile(join(index, 'manifest.json'), 'utf8'))
const dir = join(index, manifest.generation)
const metadata = JSON.parse(await readFile(join(dir, 'words.json'), 'utf8'))
const vectors = await readFile(join(dir, 'words.bin'))
const vocabulary = makeVocabulary(metadata, Uint8Array.from(vectors).buffer)
assert.equal(Object.keys(labels).length, manifest.subjects.length)
const mismatches = []
for (const subject of manifest.subjects) {
  const zh = labels[subject]
  assert.ok(zh && /\p{Script=Han}/u.test(zh), subject)
  assert.equal(zhLabel(subject), zh)
  const x = textQuery(zh, vocabulary)
  const y = textQuery(subject, vocabulary)
  if (!x || !y || !x.vector.every((v, i) => v === y.vector[i]) || x.terms[0] !== normalizeTerm(subject)) mismatches.push([subject, zh, x?.terms[0]])
}
assert.deepEqual(mismatches, [])
for (const [alias, subject] of subjectTerms) {
  assert.equal(vocabulary.aliases.get(normalizeTerm(alias)), normalizeTerm(subject), alias)
}
for (const [alias, subject] of [
  ['土豆', 'potato'],
  ['马铃薯', 'potato'],
  ['番茄', 'tomato'],
  ['西红柿', 'tomato'],
  ['柿子', 'persimmon'],
]) {
  assert.equal(translateQuery(alias).english, subject, alias)
}
assert.equal(textQuery('𠮷', vocabulary), undefined)
assert.deepEqual(textQuery('𠮷slime', vocabulary), textQuery('slime', vocabulary))
assert.equal(translateQuery('Q版英雄').english, 'chibi hero')
assert.deepEqual(translateQuery('蓝色宝箱').color?.en, 'blue')
console.log(`Checked ${manifest.subjects.length} bilingual subject pairs and ${vocabulary.aliases.size} aliases.`)
