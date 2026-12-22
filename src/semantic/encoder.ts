import { Tokenizer } from '@huggingface/tokenizers'
import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'

export async function createTextEncoder(resource: (name: string) => Promise<Response>) {
  env.wasm.numThreads = 1
  const json = async (path: string) => (await resource(path)).json()
  const spec = await json('model.json')
  if (spec.maxLength !== 64 || spec.dimensions !== 256 || !['', 'query: '].includes(spec.prefix)) throw new Error('Unexpected encoder contract')
  const [tokens, options, config, bytes] = await Promise.all([
    json('tokenizer.json'),
    json('tokenizer_config.json'),
    json('config.json'),
    resource('model.int8.onnx').then((r) => r.arrayBuffer()),
  ])
  const tokenizer = new Tokenizer(tokens, options)
  const model = await InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['wasm'] })
  const encode = async (text: string) => {
    const encoded = tokenizer.encode(spec.prefix + text, { add_special_tokens: true }).ids
    const ids = encoded.slice(0, 64)
    if (encoded.length > 64) ids[63] = encoded[encoded.length - 1]
    const tensor = (values: bigint[]) => new Tensor('int64', BigInt64Array.from(values), [1, 64])
    const input = tensor(Array.from({ length: 64 }, (_, i) => BigInt(ids[i] ?? config.pad_token_id ?? 0)))
    const mask = tensor(Array.from({ length: 64 }, (_, i) => (i < ids.length ? 1n : 0n)))
    const result = await model.run({ input_ids: input, attention_mask: mask })
    const vector = result.embedding.data
    if (!(vector instanceof Float32Array) || vector.length !== 256 || !vector.every(Number.isFinite) || Math.abs(Math.hypot(...vector) - 1) > 0.001)
      throw new Error('Invalid embedding')
    return vector
  }
  return { encode, release: () => model.release() }
}
