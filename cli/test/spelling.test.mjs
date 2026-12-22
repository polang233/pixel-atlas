import assert from 'node:assert/strict'
import { test } from 'node:test'
import subjects from '../../src/i18n/messages/subjects.zh-CN.json' with { type: 'json' }
import { correctEnglish } from '../../src/semantic/engine/spelling.ts'

const corrects = (cases) => {
  for (const [typed, expected] of Object.entries(cases)) assert.equal(correctEnglish(typed), expected, typed)
}
const keeps = (queries) => {
  for (const query of queries) assert.equal(correctEnglish(query), undefined, query)
}

test('corrects missing, wrong and swapped letters', () => {
  corrects({
    tomao: 'tomato',
    potatp: 'potato',
    dragno: 'dragon',
    drgaon: 'dragon',
    mushrom: 'mushroom',
    sheild: 'shield',
    swrod: 'sword',
    wizrad: 'wizard',
    pengiun: 'penguin',
    cofee: 'coffee',
    bananna: 'banana',
    buterfly: 'butterfly',
    strawbery: 'strawberry',
    skeliton: 'skeleton',
    elefant: 'elephant',
  })
})

test('corrects phrases and keeps the words around a typo', () => {
  corrects({
    'purpel poiton': 'purple potion',
    'tresure chset': 'treasure chest',
    'red dragno': 'red dragon',
    'show me a dragno, please!': 'show me a dragon, please!',
    '16x16 sheild': '16x16 shield',
  })
})

test('corrects several slips in one longer word', () => {
  corrects({
    acordion: 'accordion',
    strabery: 'strawberry',
    rasberry: 'raspberry',
    catterpilar: 'caterpillar',
    umberlla: 'umbrella',
    heliocpter: 'helicopter',
    refridgerator: 'refrigerator',
    binoclars: 'binoculars',
    dargno: 'dragon',
  })
})

test('corrects repeated letters and misspelled plurals', () => {
  corrects({ mushroooom: 'mushroom', dragooon: 'dragon', potatos: 'potatoes', witchs: 'witches' })
})

test('uses the other word of a phrase, which may be misspelled too', () => {
  corrects({ 'bloo bag': 'blood bag', 'skelton warior': 'skeleton warrior', 'purpel buterfly': 'purple butterfly' })
})

test('keeps valid words that no subject uses', () => {
  keeps(['status', 'mine shaft', 'poisonous', 'venomous', 'focus', 'lighthouse keeper', 'unfinished', 'reflection', 'crispier', 'stonework', 'glacial', 'monarchs', 'mechs'])
})

test('keeps regional spellings', () => {
  keeps(['gray armour', 'crystal jewellery', 'armoured', 'jewelled', 'sceptre', 'colourful harbour', 'mouldy doughnut', 'theatre'])
})

test('handles case and plural forms', () => {
  corrects({ Tomao: 'tomato', SHEILD: 'shield', sheilds: 'shields', mushroms: 'mushrooms' })
  keeps(['Dragons', 'TOMATOES', 'potatoes', 'wizards'])
})

test('repairs spacing between the parts of a subject', () => {
  corrects({ treasurechest: 'treasure chest', 'mush room': 'mushroom', 'water melon': 'watermelon', 'to mato': 'tomato' })
  keeps(['a corn', 'treasure chest'])
})

test('expands a few everyday names', () => {
  corrects({ spud: 'potato', spuds: 'potatoes', aubergine: 'eggplant' })
})

test('never rewrites a subject', () => {
  keeps(Object.keys(subjects))
})

test('keeps valid words that resemble a subject', () => {
  keeps(['portion', 'warm', 'stead', 'person', 'charm', 'sweater', 'the', 'cat', 'a quiet library at night', 'cute smiling creature with glowing eyes'])
})

test('keeps ambiguous, short and unfamiliar words', () => {
  keeps(['bloo', 'drg', 'qwertyuiop', 'blorptastic', 'zorblax quux'])
})

test('keeps colour values, identifiers and names', () => {
  keeps(['#ff00aa', 'fff', 'facade', 'c0ffee', 'rgb(12, 30, 40)', 'sheild@example.com', 'my_dragno', 'dragno.png', 'pokemon', 'Merlin', 'a knight named Dragno'])
})

test('keeps other scripts and mixed input', () => {
  keeps(['', '   ', '番茄', '红色 dragno', 'dragno 龙', 'トマト', 'épée', 'дракон'])
})

test('ignores input beyond its limits', () => {
  keeps(['dragno '.repeat(13), `dragno ${'x'.repeat(200)}`])
})
