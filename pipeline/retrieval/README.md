# Offline semantic retrieval

The index covers all 1,409,404 sprites in the current atlas. The build uses the local TinyCLIP image vectors and text tower from tomaarsen's PixelArt model. The browser downloads quantized vectors and metadata. It can search with its built-in bilingual vocabulary or accept a query vector from a compatible encoder.

## Search modes

The Explore page sends `explore: false` by default for **Precise**. The engine checks the whole input against dataset labels and subject aliases before composing vocabulary fragments. An exact match sets `exact: true` in the Worker response and uses the label's postings. A style can rank those hits. The page keeps the exact result even if the optional encoder was started. **Explore · more variety** sends `explore: true` for broader ranking. Explicit subject locks still apply.

For eligible text queries the page can show vocabulary hits first and follow up with encoder hits. If encoder refinement fails, available vocabulary results are retained. The results bar shows the active search method. While the results are in use, updates wait behind **Apply new results**. The [CLI](../../cli/README.md) omits the mode flag and runs one retrieval pass using the vocabulary or an explicitly requested encoder.

## Build

Run from the repository root. The image builder and verifier require NumPy. Vocabulary building also requires PyTorch, Transformers, and Safetensors. Both stages use the specified local data and model paths. The text stage runs in offline mode.

```sh
DATA=/path/to/dataset-cache
MODEL=/path/to/tinyclip-text-model
IMAGE_PY=/path/to/numpy-environment/bin/python
TEXT_PY=/path/to/torch-environment/bin/python
STAGE=/path/to/build-scratch/search-stage
LAYOUT=/path/to/layout.npz
INDEX=public/atlas/semantic/search

"$IMAGE_PY" -B pipeline/retrieval/build_images.py \
  --data "$DATA" --layout "$LAYOUT" --stage "$STAGE"
"$TEXT_PY" -B pipeline/retrieval/build_words.py \
  --model "$MODEL" --stage "$STAGE" --output "$INDEX"
```

The source is a 256-dimensional FP16 matrix in split order. The image builder concatenates train and validation dataset IDs while retaining each split's original ZIP order. It joins those IDs to `objects.json` and the row-major cells in `layout.npz`. It rejects a layout that drops or duplicates dataset IDs.

The builder samples 98,304 rows for spherical clustering and trains 64 coarse groups with 64 fine centroids each. Every image is assigned to the best fine centroid among its two nearest coarse groups. Full-corpus assignment and quantization work in batches over a read-only memory map. The numerical stages default to two CPU threads. Set `RETRIEVAL_THREADS` to adjust NumPy's BLAS threads. The text tower selects MPS when available and otherwise uses CPU. The text builder accepts `--device cpu` and `--batch-size 48` for tighter memory budgets.

The text builder reads all 6,194 subject pairs in [the public display catalog](../../src/i18n/messages/subjects.zh-CN.json) and derives legacy terms from `src/search-zh.ts` and adds the reviewed phrases, styles, and aliases in `terms.json`. Pass `--tsv /path/to/glossary.tsv` to include the external 6,194-subject glossary. Its supported format is `en<TAB>zh<TAB>count` with an optional header or BOM. The Chinese column accepts multiple aliases separated by `|`, `;`, `；`, or `、`. Multiple TSV inputs are accepted. Counts are ignored. A canonical display name takes priority, followed by the curated aliases, the first matching TSV assignment and the legacy dictionary.

Use a unique stage path if running concurrent builds. The text stage moves the finished stage into an immutable generation directory on the same filesystem, then atomically replaces `manifest.json`. Existing Workers keep using their loaded generation. Keep its directory available while those Workers may still be active. Serve the directory over HTTP(S) and enable CORS if assets are hosted on a different origin. Cache generation paths as immutable and allow the manifest to revalidate.

### Optional result previews

Build the preview sheets after the search index is complete. The command uses NumPy,
Pillow with WebP support, and the dataset's local `tokens.npy` and `palette.npy`.

```sh
"$IMAGE_PY" -B pipeline/retrieval/build_previews.py \
  --index "$INDEX" --layout "$LAYOUT" --data "$DATA"
```

Each nonempty image shard gets one lossless WebP in the active generation's
`previews/` directory. The build verifies the shard-to-cell mapping, stages the
sheets under `.local/`, installs the complete directory, then advertises it with
`"previews": 1` in the root manifest. Keep `.local/` and the index on the same
filesystem and run the command after any concurrent index build finishes. A rerun
accepts identical sheets for an existing generation. Serve the sheets with the
same CORS and cache policy as the other generation assets.

## Worker

Create a Worker from the importer with the relative path to `src/semantic/engine/search.worker.ts`.

```ts
const worker = new Worker(new URL('./engine/search.worker.ts', import.meta.url), { type: 'module' })
worker.postMessage({
  seq: 1,
  base: new URL('/atlas/semantic/search', location.href).href,
  query: 'glowing blue mushroom',
  style: 'dungeon',
  limit: 24,
})
```

`SearchRequest`, `SearchResponse`, and `SearchHit` are exported by `src/semantic/engine/search.ts`. The absolute `base` ends with `/semantic/search` and has no trailing slash. Use increasing `seq` values within a Worker. The Worker cancels an active request when a newer one arrives and emits at most one response for the current request. Retrying with the same or a higher sequence is supported. A failed request returns `{ seq, hits: [], error }`. Unrecognized vocabulary and holes in the old color map return an empty hit list. The Worker caps the limit at 200.

- `similar` takes priority and uses a populated cell from the old color map as the query vector. The seed is excluded from the hits. `vector` takes priority over text when no example cell is supplied. Pass a 256-dimensional `Float32Array` from the same normalized TinyCLIP space. The Worker validates its shape and normalizes it defensively.
- `style` is a soft ranking preference and can be used on its own. Its supported IDs are `dungeon`, `pastoral`, `cyberpunk`, `horror`, `medieval`, `space`, `steampunk`, `ocean`, `japanese`, `wuxia`, `ruins`, `candy`, `cthulhu`, `xianxia`, `western`, `zombie`, and `sandbox`. An empty string applies no explicit style preference.
- `subject` locks hits to one English dataset label. Matching prefers the exact label, then accepts case and punctuation normalization. Add the query or style to rank within that label.
- Recognized bilingual phrases use cached TinyCLIP embeddings. Longer queries compose recognized terms, with extra weight on the semantic head. Unknown fragments are skipped. An English label match can give a small text-ranking boost. Reranking reduces near-duplicate images and repeated labels for broad searches. Response order reflects the final score, which includes those adjustments and is specific to the query.

The search normally probes 16 image shards. A style combination can also probe up to six additional shards close to the primary query. Subject locks route through exact-label postings and expand when the initial batch has too few matching hits. The Worker holds a 12 MiB LRU for image shard buffers and fetches at most six image shards concurrently.

Direct engine consumers can construct `new SearchEngine(readAsset)` with a `SearchAssetReader` that accepts an absolute URL and `RequestInit` and returns a `Response`. An injected reader can serve a `file:` base. Failed responses become `SearchAssetError` instances with `asset` and `status` fields. For example, a missing index manifest has `asset === 'manifest.json'` and `status === 404`.

Browser consumers can send `preview: true` and pass each hit to
`thumbnail(hit)` from `src/semantic/thumbnails.ts`. Manifest preview version 1
enables an optional `locator` with the absolute sheet `url` and zero-based shard
`row`. The loader shares concurrent requests for the same sheet, runs up to six
sheet loads at a time, and keeps a 24 MiB decoded-pixel LRU. It uses
`spriteCanvas(hit.cell)` when a preview is unavailable.

## Index files

All numeric arrays are little-endian. INT8 vector rows use per-row max-absolute quantization. The stored inverse norm converts a quantized dot product to cosine similarity.

| File | Layout |
| --- | --- |
| `manifest.json` | Generation ID, dimensions, image count, atlas-cell count, subject labels, and image counts by shard |
| `centroids.bin` | Float32 inverse norms followed by 4,096 INT8 vectors of 256 values each |
| `shards/<id>.bin` | Uint32 color-map cells, Uint32 subject IDs, Float32 inverse norms, and packed 256-value INT8 rows |
| `cells/<id>.bin` | Up to 16,384 Uint32 cell locators. The high 12 bits identify the shard, the low 20 bits identify the row, and `0xffffffff` marks a hole |
| `locks/<id>.json` | Up to 64 subject posting lists of `[shardId, count]` pairs |
| `words.json` and `words.bin` | English token IDs, aliases, style IDs, and corresponding 256-value INT8 text rows |
| `previews/<id>.webp` (optional) | Lossless 16×16 RGBA sprites in image-shard row order, packed left to right. The width in pixels divided by 16 gives the number of columns. |

## Verify

The verifier checks all image rows against the source vector matrix, all row-to-cell mappings, and the full subject postings. It also measures raw top-20 recall for 16 seeded image queries and 16 text queries against exact corpus-wide cosine search. This metric covers routing and quantization before any lexical or diversity adjustments.

```sh
"$IMAGE_PY" -B pipeline/retrieval/verify_index.py \
  --data "$DATA" --layout "$LAYOUT" --index "$INDEX"

RETRIEVAL_BROWSER=/path/to/chromium \
  node pipeline/retrieval/test_browser.mjs
```

The browser test starts a local Vite server and launches an installed Chromium-based browser with a fresh profile. It exercises the Worker message interface against the full index and checks bilingual and mixed-language parity, style reranking, subject lock, image and supplied-vector search, label diversity, stale responses, and retry after a one-time HTTP failure. Its page-query fixtures cover dungeon treasure chests, deep-sea creatures, slimes, cyberpunk, and Cthulhu.

Longer phrases and unlisted Chinese terms depend on recognized vocabulary fragments. Run `node scripts/check-glossary.mjs` to verify the canonical bilingual pairs with the active index.
