# Pixel Atlas on Hugging Face

[Collection](https://huggingface.co/collections/polang233/pixel-atlas) · [Demo](https://huggingface.co/spaces/polang233/pixel-atlas-demo) · [V3 model](https://huggingface.co/polang233/pixel-atlas-v3) · [Bilingual dataset](https://huggingface.co/datasets/polang233/pixel-atlas-bilingual)

The steps below cover local builds and packaging for the dataset, Space and encoder.

[V3 model card](model/ROUND3.md) · [Dataset card](dataset/README.md) · [Space card](space/README.md)

Pixel Atlas (polang233) licenses the source code under [MPL-2.0](../LICENSE), its original data contributions under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and the adapted V3 weights under [Apache-2.0](../public/licenses/Apache-2.0.txt). See the [V3 model card](model/ROUND3.md#provenance) for upstream attribution. The default web and Space builds use vocabulary search.

（像素星图（polang233）的源码采用 MPL-2.0，项目新增的原创数据采用 CC BY 4.0，V3 适配权重采用 Apache-2.0。网页与 Space 默认使用词表。）

## Local builds

1. Build the [base atlas](../pipeline/build_atlas.py) from the extracted source ZIP. Keep the generated `pipeline/.cache/layout.npz`. Use the same source ZIP revision for all steps. When changing revisions, start with a fresh layout cache.
2. Put the upstream image vectors beside the extracted arrays. Build the [semantic landscape](../pipeline/landscape/README.md), [retrieval index and previews](../pipeline/retrieval/README.md), then [style candidates](../pipeline/styles/README.md). Verify the maps, index generation and labels before packaging.
3. Install Node.js 24 or newer and the Python dependencies for the stages you use. The dataset packager itself only needs NumPy.

For a reproducible package, record the source Git commit, upstream dataset, image-vector and TinyCLIP text snapshot revisions or checksums, any glossary inputs, and dependency versions. Record the shared `layoutSha256` and the active search `generation` with the package. The style metadata must name that generation. Use the dataset package's `SHA256SUMS` to verify the staged files.

```sh
npm ci
npm ci --prefix cli
npm run ci
npm run test:cli
npm run test:explore
npm run test:product
npm run test:collection
python3 hf/prepare_dataset.py --out .local/semantic/dataset
npm run build:space
npm run test:space
```

The browser checks use an installed Playwright Chromium. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an existing Chromium binary when needed. Both checks open a temporary loopback server. The tests exercise both languages, desktop and phone viewports, location and label consistency, similarity, style and subject controls, PNG sheet exports, rapid input, and failure recovery.

The product checks exercise both home views. The collection checks verify selection across pages, sprite links, favorites and the exported sheet. The release dataset and Space cards reuse the English screenshot from `docs/screenshots/en-explore.png`. Both cards and the V3 model card include the measured comparison chart from `docs/figures/`. The packagers rewrite these image links for their own root.

## Dataset

The dataset packager uses a new output directory and produces [the dataset card](dataset/README.md), the standalone `default` map table (`data/landscape.csv.gz`, 1,409,404 rows with no extra caption columns), the current generation of semantic assets and notices, and `SHA256SUMS`. It verifies that the map contains each original ID exactly once. The map tiles and search previews contain lossless rearrangements of the source sprites. Running without `--captions` keeps the `default` map config standalone and strips the optional `captions` block from the staged dataset card.

To include the separate `captions` config for retrieval and researchers, explicitly pass a privately prepared, audited intermediate JSONL (`id`, `en`, `zh`, `status`) via `--captions PATH`:

```sh
python3 hf/prepare_dataset.py --out .local/semantic/dataset --captions /path/to/reviewed-captions.jsonl
```

When `--captions` is supplied, the packager also stages `data/captions.jsonl.gz` (all 1,409,404 original sprite IDs ordered by zero-based original ZIP row index `datasetIndex`, with strict fields `datasetIndex`, `captionEn`, `captionZh`, `translationMethod`, and `translationStatus`) and writes exact status counts to `caption-stats.json` at the package root. `captionEn` comes from upstream `Angais/pixel-art-atlas-1.4m` (which can still disagree with the rendered sprite), while `captionZh` is machine-translated by Pixel Atlas (`"machine"` or `null`) and kept separate from the V3 training count. `translationStatus` is `candidate` (passed structural checks and eligible for optional local website display), `needs_review` (lower confidence), or `withheld` (unavailable, with `captionZh` and `translationMethod` set to `null`). There is no full human review and no guarantee that every row has a non-null Chinese translation.

The upstream ZIP, raw training translation shards, logs, and checkpoints stay out of this package. To use the semantic files on their own site, builders also need the original color atlas at the same asset root.

The published dataset also includes `data/captions.csv.gz` for the Hugging Face Dataset Viewer. It contains the same five fields and rows as `data/captions.jsonl.gz`, which remains available for download. The CSV conversion is a separate publication step beyond the local dataset packager.

## Static Space

The public demo bundles sprite tiles, original English captions from Angais and an overview map, plus the search vocabulary and subject lists. It fetches image vectors, previews, detailed map tiles and style suggestions on demand from the published dataset, pinned to revision `fd3ddd76ef0f890a91b92d15cbfdfafaaa0ade50`.

`npm run build:space` prepares a stand-alone [static HTML Space](https://huggingface.co/docs/hub/spaces-sdks-static) under `.local/semantic/space`. The interface opens in Simplified Chinese. Use `?lang=en` for English or `?lang=zh` for Chinese. Either interface accepts queries in both languages. The default build includes original sprite and caption tiles, map tiles, search previews, metadata and search shards, and omits the machine-translated Chinese caption candidates (while the website can optionally load screened `candidate` Chinese captions). Use the root of the output directory as the Space repository. Serve the directory at the HTTP origin root for local preview. The original planet and workshop links open the main site.

To reproduce the smaller public demo, build the lite variant:

```sh
PIXEL_ATLAS_SPACE_LITE=1 npm run build:space
```

It bundles the base atlas metadata, `cap/`, `l2/` and the eight files at the root of `semantic/map/`. It also bundles about 5 MB of the search index: `manifest.json` and, from the generation directory, `words.json`, `words.bin`, `centroids.bin` and `locks/`. The search worker reads these from the Space itself, so looking up a word needs no Hub redirect. The `shards/`, `cells/` and `previews/` directories of the index, map districts and tiles, and `semantic/styles/` load on demand from the pinned dataset revision above. Ranking and showing results therefore still needs the Hub.

The build also reads the local style metadata. It stops unless their color layouts match the map and the generation is `v1-f5da1fbf889d`. It also checks all eight map files and 101 local index files against one digest from the pinned dataset. To update the release, verify those files against the new dataset’s `SHA256SUMS`. Sort the relative paths under `atlas/` lexically and hash the corresponding lines (lowercase SHA-256, two spaces, path without `atlas/`, LF). Update the URL, generation and digest together in `scripts/build-space.mjs`.

### Precomputed results

An optional build step stores the first 96 results of each plain precise subject search, so the page can show them without waiting for the index shards and preview sheets. It runs the same search engine as the page on the complete local index and previews. Install the CLI dependencies first with `npm ci --prefix cli`.

```sh
node scripts/build-quick.mjs
PIXEL_ATLAS_SPACE_LITE=1 VITE_QUICK_BASE=/quick/v1-f5da1fbf889d npm run build:space
```

The script writes `public/quick/<generation>/` for the generation in the local search manifest and refuses to replace an existing directory. Remove that directory to rebuild it. `VITE_QUICK_BASE` must be `/quick/<generation>` without a trailing slash. The Space build checks that it matches the local generation and that every group is present, then copies the files into the Space. Without the variable, the build omits these files and every search uses the regular index.

Subjects are grouped by eight in manifest order. For group `g`, `g.json` lists the cells of each subject in result order, `g.webp` holds the first 12 sprites per subject and `g-more.webp` the other 84. Both sheets are lossless and 12 sprites wide. An empty list means that the regular search must handle that subject.

For the main site, set the same variable when running the regular build with the generation of its atlas. Vite copies everything under `public/quick/`, so keep only the generation you are publishing there.

### CDN assets

To load the whole atlas from a CDN instead, leave `VITE_QUICK_BASE` and `PIXEL_ATLAS_SPACE_LITE` unset and set `VITE_ATLAS_BASE` to a verified absolute HTTPS atlas prefix when building. The CDN must include the semantic directories, allow the actual Space iframe origin via CORS, and serve WebP, JSON and binary files. See [deployment notes](../deploy/README.md). A versioned asset root prevents stale combinations.

## Model

Use the measured [V3](model/ROUND3.md) export for optional browser inference. The [initial Granite pilot](model/README.md), [V2](model/ROUND2.md), [V4 MiniLM experiment](model/ROUND4.md) and [V5 Granite experiment](model/ROUND5.md) are documented for comparison. V5 failed the [round 5 acceptance criteria](../pipeline/training/ROUND5.md#selection). Use the locked `formal-B` export for research comparisons only.

Start from the measured V3 export described in the [Round 3 report](../pipeline/training/ROUND3.md). The [training guide](../pipeline/training/README.md) documents the procedure and browser parity check. Reproducing the exact weights requires the original training inputs and checkpoints. The browser uses five files from one export directory.

- `model.json`, `config.json`, `tokenizer.json`, `tokenizer_config.json`
- `model.int8.onnx`

For a local trial, open **Model & licences → Load local model** and select the five files at once. The worker checks that the bundle can encode text. Use the package checksums to verify its identity. Unloading, reloading the page or switching the interface language releases the local model. To offer an explicit download with hash verification and IndexedDB caching, set `VITE_V3_DOWNLOAD_BASE` to the directory at build time. The separate `VITE_ENCODER_BASE` enables automatic retrieval in managed previews. Use only one of the two settings at a time. A Space should use an absolute, CORS-enabled HTTPS URL. The web app first ranks with precomputed word vectors and asynchronously refines using the encoder. No search text is submitted for server-side inference. On a fresh origin with both settings blank, the app uses its vocabulary, style prompts and image vectors. In that mode the browser can still load a bundle explicitly selected by the user.

For V3, run both of these checks after building the site and Space with local assets. Save the reference as UTF-8. The checks load the five files through the browser, verify their identity, compare Python, browser and CLI embeddings and exercise search and unloading. A complete subject match in Precise mode keeps its results when the encoder is enabled.

```sh
WEB=/path/to/v3/web
python3 pipeline/training/infer.py --bundle "$WEB" --precision int8 'glowing mushroom' '蓝色史莱姆' > .local/semantic/reference.json
node scripts/test-encoder.mjs "$WEB" .local/semantic/reference.json int8 --expect-model=v3
node scripts/test-encoder.mjs "$WEB" .local/semantic/reference.json int8 --expect-model=v3 --space
```

For a V3 distribution, verify the export checksums and include the V3 model card, Apache-2.0 license text and [attribution and modification notice](model/NOTICE.txt).

To check cancellation, file integrity, storage and removal on a separate local build, set `VITE_V3_DOWNLOAD_BASE=/v3-preview` and leave the other asset and encoder variables blank. Run `npm run build` and `npm run test:model-cache -- "/path/to/v3/web"`. The test serves the local files to an isolated browser context at the configured route. Rebuild with the intended production settings before staging the site.

To stage the evaluated ONNX files with the matching card and notices, pass the isolated five-file directory to the packager. It validates the measured graph hashes and never reads the training or translation directories.

```sh
python3 hf/prepare_model.py --web "/path/to/v3/web" --out .local/semantic/model-v3
```

Optionally add `--fp32 /path/to/model.fp32.onnx`. Use a new output directory. The INT8 SHA-256 selects the matching card and notice. For the measured V3 bundle the output contains `ROUND3.md` as `README.md`, `NOTICE.txt`, `Apache-2.0.txt` and `SHA256SUMS`. The Granite notice is shared across rounds and labels the V3 licence statement explicitly. For V3 through V5, the packager also checks all four JSON files against the measured export. Preserve their original bytes, including line endings. The packager rejects unknown graphs and FP32 files from a different training round. For a different run, repeat the measurements and update the hashes and card together.

### V5 research package

From the repository root, point `export_dir` at the locked export. The optional FP32 graph sits one level above `web/`.

```sh
export_dir=path/to/round5/preview/packages/formal-B
python3 hf/prepare_model.py --web "$export_dir/web" --fp32 "$export_dir/model.fp32.onnx" --out model-v5
```

The packager places the selected files together in `model-v5/` with [ROUND5.md](model/ROUND5.md) as `README.md`, the [Granite notice](model/NOTICE.txt), `Apache-2.0.txt` and `SHA256SUMS`. Run `python3 -B -m unittest discover -s hf` to test card selection and cross-round checks with small temporary files.
