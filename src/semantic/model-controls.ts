import { onLocaleChange, t } from '../i18n'
import { bundleBytes, downloadBase } from './model-cache'
import type { createSearch } from './search'

export function bindModelDownload(container: HTMLElement, search: ReturnType<typeof createSearch>, update: () => void) {
  container.hidden = !downloadBase

  const title = document.createElement('strong')
  const about = document.createElement('p')
  const status = document.createElement('p')
  const meter = document.createElement('progress')
  const action = document.createElement('button')
  status.setAttribute('role', 'status')
  meter.max = bundleBytes
  action.type = 'button'
  container.replaceChildren(title, about, status, meter, action)

  const info = container.parentElement?.querySelector<HTMLElement>('#model-info')
  let controller: AbortController | undefined
  let deleting = false
  let notice: 'explore.cacheCancelled' | 'explore.cacheFailed' | 'explore.cacheDeleteFailed' | undefined
  let previous = search.cacheState()

  function render() {
    const state = search.cacheState()
    // Existing users must still be able to remove a saved bundle if hosting stops.
    container.hidden = !downloadBase && !state.cached && !controller
    if (previous.cached !== state.cached) notice = undefined
    if (info) {
      // The existing manual picker owns its own status and unload button.
      info.hidden = state.source === 'cache' || state.loading
      if (previous.source === 'cache' && !state.source && !state.failed) {
        info.textContent = t(import.meta.env.VITE_ENCODER_BASE?.trim() ? 'explore.modelConfigured' : 'explore.modelNone')
      }
    }
    previous = state
    title.textContent = t('explore.cacheTitle')
    about.textContent = t('explore.cacheAbout')
    meter.setAttribute('aria-label', t('explore.cacheDownload'))
    meter.hidden = !controller || meter.value === bundleBytes
    action.disabled = deleting || !!controller?.signal.aborted
    action.hidden = false
    if (controller) {
      action.textContent = t('explore.cacheCancel')
      status.textContent = meter.hidden ? t('explore.cacheChecking') : t('explore.cacheProgress', { mb: (meter.value / 1e6).toFixed(1) })
      return
    }
    action.textContent = t(state.cached ? 'explore.cacheDelete' : 'explore.cacheDownload')
    if (deleting) status.textContent = t('explore.cacheDeleting')
    else if (state.cached === undefined || (!state.cached && !globalThis.crypto?.subtle)) {
      action.hidden = true
      status.textContent = t(state.unavailable || !globalThis.crypto?.subtle ? 'explore.cacheUnavailable' : 'explore.cacheLookup')
    } else if (notice) status.textContent = t(notice)
    else if (!state.cached) status.textContent = t('explore.cacheHint')
    else if (state.loading) status.textContent = t('explore.cacheChecking')
    else if (state.failed) status.textContent = t('explore.cacheInvalid')
    else if (state.source === 'manual') status.textContent = t('explore.cacheManual')
    else status.textContent = t(state.source === 'cache' ? 'explore.cacheActive' : 'explore.cacheSaved')
  }

  action.onclick = async () => {
    if (controller) {
      controller.abort()
      render()
      return
    }
    notice = undefined
    deleting = !!search.cacheState().cached
    if (!deleting) controller = new AbortController()
    meter.value = 0
    render()
    try {
      if (controller) {
        await search.download(controller.signal, (bytes) => {
          if (bytes - meter.value < 500000 && bytes !== bundleBytes) return
          meter.value = bytes
          if (bytes === bundleBytes) render()
          else status.textContent = t('explore.cacheProgress', { mb: (bytes / 1e6).toFixed(1) })
        })
      } else await search.removeCache()
    } catch {
      notice = deleting ? 'explore.cacheDeleteFailed' : controller?.signal.aborted ? 'explore.cacheCancelled' : 'explore.cacheFailed'
    } finally {
      controller = undefined
      deleting = false
      render()
    }
    if (!notice && search.cacheState().source !== 'manual') update()
  }
  search.watchCache(render)
  onLocaleChange(render)
  render()
}
