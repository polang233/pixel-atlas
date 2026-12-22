import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { createServer } from 'vite'

const browserPath = process.env.RETRIEVAL_BROWSER
if (!browserPath) throw new Error('Set RETRIEVAL_BROWSER to a local Chromium, Chrome, or Edge executable')

const scratch = resolve('.local/retrieval')
await mkdir(scratch, { recursive: true })
const profile = await mkdtemp(`${scratch}/browser-`)
let injectFailure = true
let coldBytes = 0
let totalShardBytes = 0
const app = createServer({
  configFile: false,
  cacheDir: resolve(scratch, 'vite'),
  server: { host: '127.0.0.1', port: 0, hmr: false },
  plugins: [{
    name: 'search-browser-test',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (request.url === '/retrieval-cold-bytes') {
          response.end(String(coldBytes))
          return
        }
        if (request.url === '/retrieval-test') {
          response.setHeader('Content-Type', 'text/html')
          response.end('<!doctype html><title>Search Worker test</title><script type="module" src="/pipeline/retrieval/browser-case.js"></script>')
          return
        }
        if (request.url.startsWith('/stale/')) {
          setTimeout(() => {
            if (!response.destroyed) {
              response.statusCode = 503
              response.end('Superseded request')
            }
          }, 500)
          return
        }
        if (request.url.startsWith('/retry/')) {
          if (injectFailure && request.url.endsWith('words.bin')) {
            injectFailure = false
            response.statusCode = 503
            response.end('Injected one-time asset failure')
            return
          }
          request.url = request.url.replace('/retry/', '/atlas/semantic/search/')
        }
        if (request.url.startsWith('/atlas/semantic/search/')) {
          const shard = /\/shards\//.test(request.url)
          response.once('finish', () => {
            const bytes = Number(response.getHeader('Content-Length') ?? 0)
            coldBytes += bytes
            if (shard) totalShardBytes += bytes
          })
        }
        next()
      })
    },
  }],
})
const server = await app
let browser
let socket
try {
  await server.listen()
  const address = server.httpServer.address()
  const url = `http://127.0.0.1:${address.port}/retrieval-test`
  browser = spawn(browserPath, [
    '--headless', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--disable-background-networking',
    '--disable-component-update', '--disable-breakpad', '--disable-crash-reporter', '--disable-gpu',
    '--no-proxy-server', url,
  ], { stdio: ['ignore', 'ignore', 'pipe'] })
  let stderr = ''
  browser.stderr.on('data', (chunk) => { stderr = (stderr + chunk).slice(-6000) })
  const deadline = Date.now() + 60000
  let target
  while (Date.now() < deadline && browser.exitCode === null && !target) {
    const ports = await readFile(`${profile}/DevToolsActivePort`, 'utf8').catch(() => '')
    if (ports) {
      const [port] = ports.split('\n')
      const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => [])
      target = targets.find((item) => item.type === 'page' && item.url === url)
    }
    if (!target) await delay(100)
  }
  if (!target) throw new Error(`Chromium DevTools did not start\n${stderr}`)
  socket = new WebSocket(target.webSocketDebuggerUrl)
  await once(socket, 'open')
  let id = 0
  function evaluate(expression) {
    const current = ++id
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Chromium DevTools timed out')), 5000)
      const read = ({ data }) => {
        const message = JSON.parse(data)
        if (message.id !== current) return
        socket.removeEventListener('message', read)
        clearTimeout(timeout)
        if (message.error) reject(new Error(message.error.message))
        else resolve(message.result.result.value)
      }
      socket.addEventListener('message', read)
      socket.send(JSON.stringify({ id: current, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }))
    })
  }
  let result
  while (Date.now() < deadline && !result) {
    result = await evaluate('window.searchTestResult')
    if (!result) await delay(100)
  }
  if (!result?.ok) throw new Error(result?.error ?? `Worker test timed out\n${stderr}`)
  console.log(JSON.stringify({ ...result.summary, totalShardBytesServed: totalShardBytes }, null, 2))
} finally {
  socket?.close()
  browser?.kill()
  await server.close()
}
