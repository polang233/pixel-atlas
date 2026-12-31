// Check what crawlers and visitors receive before any JavaScript runs.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { DOMParser, parseHTML } from 'linkedom'
import { LOCALES, SITE_URL } from '../src/i18n/locales.ts'

const read = (path) => readFile(`dist/${path}`, 'utf8')
const sitemap = new DOMParser().parseFromString(await read('sitemap.xml'), 'text/xml')
const urls = [...sitemap.querySelectorAll('loc')].map((loc) => loc.textContent)
assert.ok((await read('robots.txt')).includes(`Sitemap: ${SITE_URL}/sitemap.xml`))
assert.ok((await readFile('dist/favicon.ico')).length > 0)
const titles = new Set()
for (const [lang, { path }] of Object.entries(LOCALES)) {
  for (const section of ['', 'explore/']) {
    const url = SITE_URL + path + section
    const { document } = parseHTML(await read(`${path.slice(1)}${section}index.html`))
    const href = (selector) => document.querySelector(selector)?.getAttribute('href')
    assert.equal(urls.filter((entry) => entry === url).length, 1, url)
    assert.equal(document.documentElement.lang, lang)
    assert.equal(href('link[rel=canonical]'), url)
    assert.equal(document.querySelector('meta[property="og:url"]')?.content, url)
    assert.ok(document.title && !titles.has(document.title), url)
    titles.add(document.title)
    assert.ok(document.querySelector('meta[name=description]')?.content.trim(), url)
    assert.equal(document.querySelectorAll('h1').length, 1, url)
    for (const [code, locale] of Object.entries({ ...LOCALES, 'x-default': LOCALES['zh-CN'] })) {
      assert.equal(href(`link[hreflang="${code}"]`), SITE_URL + locale.path + section)
    }
    if (section) {
      assert.equal(href('#atlas-link'), path)
      assert.equal(href('#aseprite-guide'), `${path}#aseprite`)
      assert.equal(href('#language'), lang === 'en' ? '/explore/' : '/en/explore/')
      assert.equal(document.querySelector('#language').textContent, lang === 'en' ? '中文' : 'EN')
      for (const view of ['planet', 'continent']) assert.equal(href(`[data-world="${view}"]`), `${path}?v=${view}#hero`)
    } else {
      assert.equal(href('.ase-link'), '#aseprite')
      assert.equal(href('.outro-ase'), '#aseprite')
      assert.equal(
        href('#ase-guide .ase-community'),
        'https://community.aseprite.org/t/pixel-atlas-for-aseprite-free-offline-sprite-search-in-english-and-chinese/29399',
      )
      for (const area of ['.vault-links', '.ase-release']) {
        const link = document.querySelector(`${area} .itch-link`)
        assert.equal(link?.getAttribute('href'), 'https://polang233.itch.io/pixel-atlas-for-aseprite')
        assert.ok(link.getAttribute('aria-label')?.includes('itch.io'))
        assert.equal(link.getAttribute('target'), '_blank')
        assert.equal(link.getAttribute('rel'), 'noopener')
      }
      assert.ok(document.querySelector('#ase-guide [data-ase-lesson]')?.textContent.trim())
      assert.equal(href('.explore-link'), `${path}explore/`)
    }
    console.log('OK', url, document.title)
  }
}
