#!/usr/bin/env node
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { DEFAULT_BASE } from '../cli/arguments.mjs'
import { atlasAssets } from '../cli/assets.mjs'
import { searchAtlas } from '../cli/semantic-search.mjs'
import { createAtlas, renderSheet } from '../cli/sprites.mjs'
import pkg from './package.json' with { type: 'json' }

// A mirror is chosen by the operator at startup, never by a tool argument.
const base = process.env.PIXEL_ATLAS_BASE || DEFAULT_BASE
const atlas = createAtlas(atlasAssets(base))
const server = new McpServer({ name: pkg.name, version: pkg.version })
const cell = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).describe('Atlas cell returned by search, not the dataset ID.')
const label = z.string().trim().min(1).max(96).regex(/[\p{L}\p{N}]/u)
const filters = {
  style: label.optional().describe('Style ID, e.g. dungeon, to bias the ranking.'),
  subject: label.optional().describe('Restrict results to an exact English atlas subject.'),
  limit: z.number().int().min(1).max(24).default(8),
}

function register(name, description, schema, handle) {
  server.registerTool(name, {
    description,
    inputSchema: z.strictObject(schema),
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, async (args) => {
    try {
      const { data, image } = await handle(args)
      const content = [{ type: 'text', text: JSON.stringify(data) }]
      if (image) content.push({ type: 'image', mimeType: 'image/png', data: image.toString('base64') })
      return { content, structuredContent: data }
    } catch (error) {
      const message = error.code && error.path ? 'Cannot read the configured atlas (' + error.code + ').' : error.message
      return { isError: true, content: [{ type: 'text', text: message }] }
    }
  })
}

// A private or alternate layout may use different cells. Do not link those to the public map.
function link(params) {
  if (base !== DEFAULT_BASE) return {}
  const query = new URLSearchParams({ ...params, utm_source: 'mcp' })
  return { url: 'https://pixelatlas.org/explore/?' + query }
}

async function find({ query = '', cell, limit, style = '', subject = '' }) {
  const command = cell === undefined ? 'search' : 'similar'
  const hits = await searchAtlas(atlas, { command, query, cell, limit, style, subject })
  const params = query ? { q: query } : { similar: cell }
  if (style) params.style = style
  if (subject) params.subject = subject
  return { data: { ...link(params), hits: hits.map(hit => ({ ...hit, ...link({ cell: hit.cell }) })) } }
}

register('pixel_atlas_search', 'Find 16×16 pixel sprites by Chinese or English keywords. Returns ranked cells, subjects and scores.', {
  query: z.string().trim().min(1).max(256), ...filters,
}, find)

register('pixel_atlas_similar', 'Find visually similar sprites, excluding the reference cell.', { cell, ...filters }, find)

register('pixel_atlas_get', 'Return one original 16×16 PNG with its dataset ID, subject and caption.', { cell }, async ({ cell }) => {
  const { image, sprites: [sprite] } = await renderSheet(atlas, [{ cell }], 1)
  return { data: { ...sprite, ...link({ cell }) }, image }
})

register('pixel_atlas_sheet', 'Arrange 1–24 selected cells in order. Returns a PNG sprite sheet and pixel coordinates in memory.', {
  cells: z.array(cell).min(1).max(24),
  columns: z.number().int().min(1).max(24).default(4),
}, async ({ cells, columns }) => {
  const { image, ...data } = await renderSheet(atlas, cells.map(cell => ({ cell })), columns)
  return { data, image }
})

await server.connect(new StdioServerTransport())
