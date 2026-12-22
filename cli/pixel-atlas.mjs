#!/usr/bin/env node
import { parseCommand, usage } from './arguments.mjs'
import { atlasAssets } from './assets.mjs'

async function run(args) {
  const options = parseCommand(args)
  if (!options) {
    console.log(usage)
    return
  }

  const { createAtlas, getSprite, writeSheet } = await import('./sprites.mjs')
  const atlas = createAtlas(atlasAssets(options.base))
  let result
  if (options.command === 'get') {
    result = await getSprite(atlas, options.cell, options.out)
  } else {
    const { searchAtlas } = await import('./semantic-search.mjs')
    const hits = await searchAtlas(atlas, options)
    result = options.command === 'sheet' ? await writeSheet(atlas, hits, options.columns, options.out) : hits
  }
  console.log(JSON.stringify(result, null, 2))
}

try {
  await run(process.argv.slice(2))
} catch (error) {
  console.error(`pixel-atlas: ${error.message}`)
  process.exitCode = 1
}
