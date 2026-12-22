# Offline semantic landscape

The semantic map places all 1,409,404 Pixel Atlas sprites on a 2,272 × 1,464 grid. Five authored continental outlines group 24 bilingual regions. The overview contains terrain and tidal shelves. Its transparent water cells can be painted by the client.

## Browser rendering

The home page and standalone search share the same [map surface](../../src/semantic/world.ts) and [camera](../../src/semantic/camera.ts). Hovering highlights the region name and border. Clicking land zooms in step by step, clicking a region name searches that region, and clicking a rendered sprite opens the real asset. Zoom all the way in to inspect individual pixels.

The [terrain](../../src/semantic/terrain.ts) renderer draws shallows and region borders from the original overview and region masks. The shading carries no confidence score. The [sprite stamps](../../src/semantic/stamps.ts) use real samples, preserve original dataset IDs, and hit-test opaque pixels on click. In portrait view, the map axes swap and each sprite stays upright.

After building with local assets, run `npm run test:islands` for both site entry points and `node scripts/test-islands.mjs --space` for the static Space.

## Build

Run from the repository root. Set `PYTHON` to a virtual environment (Python 3.9, NumPy 2.0.2, SciPy 1.13.1, scikit-learn 1.6.1, Pillow 11.3.0, and threadpoolctl). Use the same dependency versions when rebuilding the curated cluster catalog. The build uses no model or network access.

```sh
PYTHON=python3
DATA=/path/to/extracted-atlas-and-vectors
LAYOUT=pipeline/.cache/layout.npz
SCRATCH=.local/landscape
OUT=public/atlas/semantic/map

"$PYTHON" -B pipeline/landscape/semantics.py --data "$DATA" --scratch "$SCRATCH"
"$PYTHON" -B pipeline/landscape/build_map.py base --data "$DATA" --layout "$LAYOUT" --scratch "$SCRATCH" --out "$OUT"
"$PYTHON" -B pipeline/landscape/build_map.py tiles --data "$DATA" --layout "$LAYOUT" --scratch "$SCRATCH" --out "$OUT"
"$PYTHON" -B pipeline/landscape/verify_map.py --data "$DATA" --layout "$LAYOUT" --out "$OUT"
```

The first command reads `vectors.npy`, `split.npy`, and `objects.json`. Use the existing TinyCLIP image-vector corpus for this catalog. Vectors are in train-then-validation order, with original order preserved within each split. Tokens, object labels, and the original IDs in the color layout use dataset order. `tokens.npy` and `palette.npy` supply the exact RGBA for samples and tiles.

Keep the in-progress files and the reusable clustering cache under the ignored scratch directory on the same filesystem as the output. The base build can reuse the cache after cartography, palette, or sampling changes. A change to the base grid requires a tile rebuild. `verify_map.py --base-only` can check the base while tiles are encoding. The full verifier checks the occupied tile set and compares all decoded RGBA pixels against the source tokens and palette.

## Layout

A 120,000-vector sample fits a PCA basis and 160 semantic microclusters. The full corpus is projected and assigned in batches. `world.py` associates each cluster with a named region, using object frequencies and representative members from `clusters.txt`. Inspect that report and update the catalog if the embedding corpus or clustering changes.

Each continent is rasterized from authored coastal outlines. Its regions are separated by a weighted Voronoi diagram that matches the population of each region. A two-dimensional regional projection and recursive spatial partitioning place related sprites near each other while filling exactly one land cell per original ID. Terrain uses regional palettes, quantized relief, biome-specific details, and narrow coastal bands inside the land mask.

Sample candidates are selected for cluster relevance and visible sprite area within spatial bins. The first 100 are spread across the regions with a minimum of four per region. The remainder prioritize distance from earlier picks and representative sprites.

## Files and coordinates

All grids are row-major with the origin at the upper-left. For width `width`, a cell at `(x, y)` has `gridIndex = y * width + x`. Color-map cells are row-major indices into the old color layout.

| File | Contract |
| --- | --- |
| `meta.json` | `{width,height,count,regions}`. Each region is `{id,en,zh,x,y,count,query}`, with IDs starting at zero, an in-region anchor, and an English search query. |
| `overview.png` | RGBA PNG with one pixel per cell. Land is opaque and water is transparent. |
| `grid.bin` | Little-endian signed Int32 per cell. Each land entry is a color-map cell, with `-1` for water. |
| `regions.bin` | Uint8 per cell. Water is `255`. |
| `samples.json` | 4,096 entries of `[gridIndex,colorMapCell,regionId]` in display-priority order. |
| `samples.webp` | Lossless 1,024 × 1,024 sheet. Sample `i` starts at `((i % 64) * 16, (i // 64) * 16)`. |
| `districts/X_Y.webp` | Intermediate zoom sheets. Each 64 × 64 sheet samples the center sprite at offset (4,4) in each 8 × 8 group of cells. |
| `tiles/X_Y.webp` | Lossless 512 × 512 WebP for the 32 × 32 cells starting at `(32 * X, 32 * Y)`. Water and edge padding are transparent. All-water tiles are omitted. |

The current build contains 1,814 tiles. The base stage also emits gzip-compressed copies of both grids for browsers with DecompressionStream. Serve the .gzip files as binary files without a Content-Encoding header. The raw copies remain available for older browsers and offline verification.
