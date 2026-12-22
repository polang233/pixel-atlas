import { type CellInfo, cellInfo, useChineseCaptions } from '../atlas'
import { zip } from '../zip'
import type { SearchHit } from './engine/search'
import type { Filters } from './search'
import { thumbnail } from './thumbnails'

// Bound concurrent tile requests, preserving ranking even when responses arrive out of order.
export async function exportSheet(hits: SearchHit[], filters: Filters, progress: (n: number) => void, signal: AbortSignal) {
  const columns = Math.min(12, hits.length)
  const sheet = document.createElement('canvas')
  sheet.width = columns * 16
  sheet.height = Math.ceil(hits.length / columns) * 16
  const ctx = sheet.getContext('2d')!
  const includeZh = useChineseCaptions()
  const sprites: Array<Omit<CellInfo, 'id'> & { x: number; y: number; datasetIndex: number; intent?: string }> = []
  let next = 0,
    done = 0
  const work = async () => {
    while (next < hits.length) {
      signal.throwIfAborted()
      const i = next++
      const { cell } = hits[i]
      const [image, info] = await Promise.all([thumbnail(hits[i]), cellInfo(cell, includeZh)])
      signal.throwIfAborted()
      if (!info || !image) throw new Error('Missing sprite')
      const x = (i % columns) * 16,
        y = Math.floor(i / columns) * 16
      sprites[i] = {
        x,
        y,
        datasetIndex: info.id,
        cell,
        caption: info.caption,
        subject: info.subject,
        captionZh: info.captionZh,
        captionZhStatus: info.captionZhStatus,
        intent: filters.parts?.[hits[i].part ?? -1],
      }
      ctx.drawImage(image, x, y)
      progress(++done)
    }
  }
  await Promise.all(Array.from({ length: 5 }, work))
  const manifest = {
    source: 'https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m',
    licence: 'Sprites: CC0 by Angais, subject to Krea and third-party terms. Layout: CC BY 4.0, Pixel Atlas.',
    filters,
    columns,
    tileSize: 16,
    sprites,
  }
  const png = await new Promise<Blob>((ok, fail) => sheet.toBlob((b) => (b ? ok(b) : fail(new Error('PNG export failed'))), 'image/png'))
  const archive = zip([
    { name: 'sprites.png', data: new Uint8Array(await png.arrayBuffer()) },
    { name: 'manifest.json', data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) },
  ])
  signal.throwIfAborted()
  const a = document.createElement('a')
  const url = URL.createObjectURL(archive)
  a.href = url
  a.download = 'pixel-atlas.zip'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}
