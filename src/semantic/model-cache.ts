export const modelNames = ['config.json', 'model.json', 'tokenizer.json', 'tokenizer_config.json', 'model.int8.onnx']
export const bundleBytes = 124_117_884
export const downloadBase = import.meta.env.VITE_V3_DOWNLOAD_BASE?.trim() || ''
const key = 'v3-int8'
const store = 'models'

// A single record makes replacement atomic. Resolve writes only after commit.
async function access<T>(mode: IDBTransactionMode, operation: (models: IDBObjectStore) => IDBRequest<T>, signal?: AbortSignal) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('pixel-atlas-encoders', 1)
    const timeout = AbortSignal.timeout(5000)
    timeout.onabort = () => reject(timeout.reason)
    open.onupgradeneeded = () => open.result.createObjectStore(store)
    open.onerror = () => {
      timeout.onabort = null
      reject(open.error)
    }
    open.onsuccess = () => {
      timeout.onabort = null
      if (timeout.aborted) open.result.close()
      else resolve(open.result)
    }
  })
  try {
    signal?.throwIfAborted()
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(store, mode)
      const request = operation(transaction.objectStore(store))
      const abort = () => {
        try {
          transaction.abort()
        } catch {
          // The transaction has already committed.
        }
      }
      signal?.addEventListener('abort', abort)
      transaction.onabort = () => {
        signal?.removeEventListener('abort', abort)
        reject(transaction.error ?? signal?.reason)
      }
      transaction.oncomplete = () => {
        signal?.removeEventListener('abort', abort)
        resolve(request.result)
      }
    })
  } finally {
    db.close()
  }
}

export const hasModel = async () => (await access('readonly', (models) => models.count(key))) > 0
export const readModel = () => access<File[] | undefined>('readonly', (models) => models.get(key))
export const saveModel = (files: File[], signal: AbortSignal) => access('readwrite', (models) => models.put(files, key), signal)
export const deleteModel = () => access('readwrite', (models) => models.delete(key))

export async function downloadFiles(signal: AbortSignal, progress: (bytes: number) => void) {
  if (!downloadBase || !globalThis.crypto?.subtle) throw new Error('V3 download unavailable')
  const base = new URL(downloadBase, location.href)
  if (!['https:', 'http:'].includes(base.protocol)) throw new Error('Invalid model URL')
  if (!base.pathname.endsWith('/')) base.pathname += '/'
  const files: File[] = []
  let bytes = 0
  for (const name of modelNames) {
    const response = await fetch(new URL(name, base), { signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
    if (!response.ok || !response.body) throw new Error('Missing model file')
    const reader = response.body.getReader()
    const chunks: BlobPart[] = []
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > bundleBytes) {
        await reader.cancel()
        throw new Error('Oversized model')
      }
      chunks.push(value)
      progress(bytes)
    }
    files.push(new File(chunks, name))
  }
  if (bytes !== bundleBytes) throw new Error('Incomplete model')
  return files
}
