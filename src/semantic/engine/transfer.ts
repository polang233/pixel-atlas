// Shared by the page, the search worker and the CLI, so nothing here may touch the DOM or Vite's env.

/** Milliseconds a server may take to answer. */
const ANSWER = 25000
/** Milliseconds an answered transfer may go without delivering a single byte. */
const SILENCE = 20000

/**
 * A request that gives up on silence, never on size. A slow connection can take minutes over a
 * large file as long as it keeps arriving, while a dead one is still noticed.
 *
 * `request` receives the signal to pass on. Aborting `init.signal` cancels the answer and the body.
 */
export async function steadyFetch(
  request: (init: RequestInit) => Promise<Response>,
  init: RequestInit = {},
  { answer = ANSWER, silence = SILENCE }: { answer?: number; silence?: number } = {},
): Promise<Response> {
  const stalled = new AbortController()
  const watch = (ms: number) => setTimeout(() => stalled.abort(new DOMException('The transfer stalled', 'TimeoutError')), ms)
  const signal = init.signal ? AbortSignal.any([init.signal, stalled.signal]) : stalled.signal

  const waiting = watch(answer)
  let response: Response
  try {
    response = await request({ ...init, signal })
  } finally {
    clearTimeout(waiting)
  }
  if (!response.ok || !response.body) return response

  const reader = response.body.getReader()
  const body = new ReadableStream<Uint8Array>({
    // The clock only runs while a read is waiting for the network, not while the page is busy.
    async pull(controller) {
      const timer = watch(silence)
      try {
        const { done, value } = await reader.read()
        if (done) controller.close()
        else controller.enqueue(value)
      } finally {
        clearTimeout(timer)
      }
    },
    cancel: (reason) => reader.cancel(reason),
  })
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers })
}
