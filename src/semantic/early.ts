interface EarlyDownload {
  response: Promise<Response>
  stop: AbortController
}

declare global {
  interface Window {
    /** Downloads by URL that scripts/quick-start.mjs began while this code was still loading. */
    quickStart?: Record<string, EarlyDownload>
  }
}

/** A fetch() that takes over the early download of a file, once. It never requests the file a second time unless that failed. */
export async function earlyFetch(url: string, init: RequestInit): Promise<Response> {
  const started = window.quickStart
  const early = started?.[url]
  if (!started || !early) return fetch(url, init)
  delete started[url]
  const { signal } = init
  const stop = () => early.stop.abort(signal?.reason)
  if (signal?.aborted) stop()
  else signal?.addEventListener('abort', stop, { once: true })
  try {
    return await early.response
  } catch (error) {
    if (signal?.aborted) throw error
    return fetch(url, init)
  }
}
