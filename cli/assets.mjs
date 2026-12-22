import { readFile } from 'node:fs/promises'
import { resolve, sep } from 'node:path'
import { platform } from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'

function baseURL(value) {
  // Windows also accepts drive-relative paths such as C:atlas.
  const drivePath = platform === 'win32' && /^[a-z]:/i.test(value)
  const absoluteURL = /^[a-z][a-z\d+.-]*:/i.test(value) && !drivePath
  const url = absoluteURL ? new URL(value) : pathToFileURL(resolve(value) + sep)
  if (!['file:', 'http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('--base must be a directory, a file URL, or an HTTP(S) URL without credentials, query, or fragment')
  }
  if (!url.pathname.endsWith('/')) url.pathname += '/'
  return url
}

function missingFile(error) {
  return error.code === 'ENOENT' || error.code === 'ENOTDIR'
}

async function request(url, { signal, cache } = {}) {
  const timeout = AbortSignal.timeout(30_000)
  const response = await fetch(url, { signal: signal ? AbortSignal.any([timeout, signal]) : timeout, cache })
  if (!response.ok) await response.body?.cancel()
  return response
}

export function atlasAssets(base) {
  const root = baseURL(base)
  const local = root.protocol === 'file:'

  function assetURL(path) {
    if (!path.split('/').every((part) => /^[a-z\d_.-]+$/i.test(part) && part !== '.' && part !== '..')) {
      throw new Error('Invalid atlas asset path')
    }
    return new URL(path, root)
  }

  async function read(path) {
    const url = assetURL(path)
    if (local) return readFile(fileURLToPath(url))
    const response = await request(url)
    if (!response.ok) throw new Error(`Atlas asset ${path} returned HTTP ${response.status}`)
    return Buffer.from(await response.arrayBuffer())
  }

  return {
    root,
    read,
    async response(path, init) {
      const url = assetURL(path)
      if (!local) return request(url, init)
      try {
        return new Response(await readFile(fileURLToPath(url), { signal: init.signal }))
      } catch (error) {
        if (missingFile(error)) return new Response(null, { status: 404 })
        throw error
      }
    },
    async json(path) {
      const bytes = await read(path)
      try {
        return JSON.parse(bytes.toString('utf8'))
      } catch (cause) {
        throw new Error(`Invalid JSON in atlas asset ${path}`, { cause })
      }
    },
  }
}
