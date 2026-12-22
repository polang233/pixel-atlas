import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { env } from 'onnxruntime-web/wasm'
import { createTextEncoder } from './encoder'

env.wasm.wasmPaths = { wasm }

// The five browser files in ROUND3 from hf/prepare_model.py.
const V3_HASHES = {
  'model.int8.onnx': '66db7036dd7917a6fc9bcb5b4401fa068f0846ca1f98946325d461d3aa118229',
  'config.json': 'cbafb0b318a789a22e8f4e12567d1330a65e4551cfd4f9b436ce315e151e9a93',
  'model.json': '5c50ac6c93341c273bdb47e5c0c196e94e26e9ab3b0661110068bb13849a2e75',
  'tokenizer.json': '51947676cae1f991fa51c6b9a24e14ee5460e5f0b9f692f13bb3159829d1592a',
  'tokenizer_config.json': '502d7ee2ccbbbce5c96407480b120ef21cba1e5e1e7d36e4b56cdceb4c142772',
}

async function identify(files: File[]): Promise<'v3' | 'custom'> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) return 'custom'
  try {
    for (const [name, expected] of Object.entries(V3_HASHES)) {
      const file = files.find((entry) => entry.name === name)
      if (!file) return 'custom'
      const digest = await subtle.digest('SHA-256', await file.arrayBuffer())
      const actual = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
      if (actual !== expected) return 'custom'
    }
    return 'v3'
  } catch {
    return 'custom'
  }
}

async function build(base?: string, files?: File[]) {
  async function resource(name: string) {
    if (files) {
      const selected = files.find((f) => f.name === name)
      if (!selected) throw new Error(`Missing ${name}`)
      return new Response(selected)
    }
    if (!base) throw new Error('Missing encoder source')
    const response = await fetch(`${base}/${name}`, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(120000) })
    if (!response.ok) throw new Error(`Missing ${name}`)
    return response
  }
  return createTextEncoder(resource)
}

let ready: Awaited<ReturnType<typeof build>> | undefined
let latest = 0
let tail = Promise.resolve()
interface EncoderRequest {
  seq: number
  base?: string
  text: string
  files?: File[]
  requireV3?: boolean
}
self.onmessage = ({ data: { seq, base, text, files, requireV3 } }: MessageEvent<EncoderRequest>) => {
  latest = seq
  // Run one inference at a time and skip queued requests superseded by new input.
  tail = tail.then(async () => {
    if (latest !== seq) return
    try {
      const model = files ? await identify(files) : undefined
      if (requireV3 && (model !== 'v3' || files?.length !== Object.keys(V3_HASHES).length)) throw new Error('Invalid V3 bundle')
      ready ??= await build(base, files)
      if (latest !== seq) return
      const vector = await ready.encode(text)
      if (latest === seq) self.postMessage({ seq, vector, model })
    } catch {
      if (latest === seq) self.postMessage({ seq, error: true })
    }
  })
}
