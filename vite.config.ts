import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { parseHTML } from 'linkedom'
import { defineConfig } from 'vite'
import { quickConfig } from './scripts/quick-config.mjs'
import { injectQuickStart } from './scripts/quick-start.mjs'
import { applyMessages } from './src/i18n/dom.ts'
import { LOCALES, type Locale } from './src/i18n/locales.ts'

const quick = process.env.VITE_QUICK_BASE?.trim()

export default defineConfig({
  define: quickConfig(quick),
  build: { rollupOptions: { input: { site: resolve('index.html'), explore: resolve('explore/index.html') } } },
  worker: { format: 'es' },
  plugins: [
    {
      name: 'locale-preview-paths',
      apply: 'serve',
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          const url = new URL(req.url ?? '/', 'http://localhost')
          if (/^\/(en\/)?explore\/?$/.test(url.pathname)) req.url = `/explore/index.html${url.search}`
          next()
        })
      },
      configurePreviewServer(server) {
        // Preview's SPA fallback would otherwise serve the Chinese entry at /en.
        server.middlewares.use((req, res, next) => {
          const url = new URL(req.url ?? '/', 'http://localhost')
          const locale = Object.values(LOCALES).find((item) => item.path !== '/' && `${url.pathname}/` === item.path)
          if (!locale) return next()
          res.writeHead(308, { Location: locale.path + url.search })
          res.end()
        })
      },
    },
    {
      name: 'prerender-locales',
      apply: 'build',
      async writeBundle(options) {
        const out = resolve(options.dir ?? 'dist')
        const source = await readFile(resolve(out, 'index.html'), 'utf8')
        const explorer = await readFile(resolve(out, 'explore/index.html'), 'utf8')
        for (const locale of Object.keys(LOCALES) as Locale[]) {
          const { document } = parseHTML(source)
          const inline = [...document.querySelectorAll('[data-i18n], [data-i18n-html], [data-i18n-attr]')].map((el) => ({
            el,
            text: el.textContent,
            html: el.innerHTML,
            attrs: (el.getAttribute('data-i18n-attr') ?? '')
              .split(';')
              .filter((s) => s.trim())
              .map((s) => {
                const [attr, key] = s.split(':').map((part) => part.trim())
                return { attr, key, value: el.getAttribute(attr) }
              }),
          }))
          applyMessages(document, locale)
          if (locale === 'zh-CN') {
            for (const { el, text, html, attrs } of inline) {
              if (el.hasAttribute('data-i18n') && text !== el.textContent) this.warn(`Inline text differs: ${el.getAttribute('data-i18n')}`)
              if (el.hasAttribute('data-i18n-html') && html !== el.innerHTML) this.warn(`Inline HTML differs: ${el.getAttribute('data-i18n-html')}`)
              for (const { attr, key, value } of attrs) if (value !== el.getAttribute(attr)) this.warn(`Inline ${attr} differs: ${key}`)
            }
          }
          const dir = resolve(out, `.${LOCALES[locale].path}`)
          await mkdir(dir, { recursive: true })
          await writeFile(resolve(dir, 'index.html'), document.toString())
          const view = parseHTML(explorer).document
          applyMessages(view, locale)
          // The interactive map adds the current search state to these links after startup.
          const home = LOCALES[locale].path
          view.querySelector('#atlas-link')!.setAttribute('href', home)
          for (const link of view.querySelectorAll('[data-world]')) {
            link.setAttribute('href', `${home}?v=${link.getAttribute('data-world')}#hero`)
          }
          const other = locale === 'en' ? 'zh-CN' : 'en'
          view.querySelector('#language')!.setAttribute('href', `${LOCALES[other].path}explore/`)
          await mkdir(resolve(dir, 'explore'), { recursive: true })
          await writeFile(resolve(dir, 'explore/index.html'), injectQuickStart(view.toString(), quick))
        }
      },
    },
  ],
})
