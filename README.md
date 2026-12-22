<p align="center">
  <img src="docs/readme-banner.png" alt="Pixel Atlas · 像素星图 — Every pixel a star" width="100%" />
</p>

# Pixel Atlas · 像素星图

English · [简体中文](README.zh-CN.md)

<p>
  <a href="https://pixelatlas.org"><img alt="Website: pixelatlas.org" src="https://img.shields.io/badge/site-pixelatlas.org-ffcc4d?labelColor=07060c" /></a>
  <a href="https://pixelatlas.org/en/"><img alt="1,409,404 sprites" src="https://img.shields.io/badge/sprites-1%2C409%2C404-ffd48a?labelColor=07060c" /></a>
  <a href="https://pixelatlas.org/en/"><img alt="6,194 searchable subjects" src="https://img.shields.io/badge/subjects-6%2C194-8ad1ff?labelColor=07060c" /></a>
  <a href="https://pixelatlas.org/en/#toolbox"><img alt="28 community tools" src="https://img.shields.io/badge/toolbox-28%20tools-ffa86b?labelColor=07060c" /></a>
  <a href="https://github.com/polang233/pixel-atlas/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/polang233/pixel-atlas?style=flat&label=stars&color=ffcc4d&labelColor=07060c" /></a>
  <a href="https://github.com/polang233/pixel-atlas/commits/main"><img alt="Last commit" src="https://img.shields.io/github/last-commit/polang233/pixel-atlas?label=updated&color=a6e98a&labelColor=07060c" /></a>
  <a href="https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m"><img alt="Sprites: Angais/pixel-art-atlas-1.4m on Hugging Face" src="https://img.shields.io/badge/%F0%9F%A4%97%20sprites-pixel--art--atlas--1.4m-ffd21e" /></a>
  <a href="https://x.com/polang233"><img alt="X: @polang233" src="https://img.shields.io/badge/X-%40polang233-000000?logo=x" /></a>
</p>

**Pixel Atlas turns 1.4 million 16×16 pixel sprites into a searchable browser atlas for indie game developers, pixel artists, tool builders, and retrieval researchers.**

Find sprites by subject, color, or visual meaning, pin a subject to compare 17 automated style prompts or visually similar matches, and export a PNG sprite sheet with `manifest.json` directly in your browser.

- **Two atlas views:** **Color Planet** (sprites laid out by average color, with five playable retro worlds, a browser-local workshop, and a community toolbox) and **Semantic Landscape** (five continents and 24 bilingual regions, via the home switcher or at `/explore/` and `/en/explore/`).
- **Local-first search:** Defaults to built-in bilingual vocabulary search in **Precise** mode; the optional V3 INT8 encoder runs client-side from local files or a configured, user-initiated download.
- **Separate artifact distribution:** This repository ships the Pixel Atlas v1.0.0 source code, data pipelines, CLI, agent skills, and packagers. Generated data artifacts (base color atlas, semantic dataset, and its separate machine-translated `captions` config), static Space builds, and optional V3 INT8 encoder files are distributed separately from this repository and can also be built locally from upstream inputs.

**Three things to try**
1. **Color and subject search** in Color Planet: search `slime`, `blue chest`, or `#ff4d6d`, jump to their home on the map, and export a batch sprite sheet.
2. **Subject pinning and style comparison** in Semantic Landscape: search `dungeon chest` or `地牢宝箱`, pin the subject, then switch across 17 automated style prompts or run image-to-image similarity.
3. **Scene kits and descriptive queries** in Explore (`/explore/` or `/en/explore/`): search `abandoned mine` for one of six curated scene kits, or load the optional V3 INT8 encoder and try `glowing blue mushroom`.

<a href="https://x.com/polang233/status/2121321754799038615"><img src="docs/screenshots/video-cover-en.png" alt="Pixel Atlas trailer: 1,409,404 sprites, sorted by color" width="100%" /></a>
<p align="center"><a href="https://x.com/polang233/status/2121321754799038615">▶ Watch the 43-second trailer on X</a></p>

**Release channels:** This GitHub repository distributes the Pixel Atlas v1.0.0 source code. The public site at <https://pixelatlas.org> (Chinese) and <https://pixelatlas.org/en/> (English) and any Hugging Face packages (semantic dataset, optional `captions` config, static Space, and V3 encoder files) are published independently. Check each release channel for current availability and downloadable packages, or build the data artifacts locally from upstream inputs.

> Pixel Atlas is an independent project built on upstream sprites from [Angais/pixel-art-atlas-1.4m](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m) with no affiliation to the original dataset author.

## By the numbers

| | |
|---:|---|
| **1,409,404** | 16×16 sprites from `Angais/pixel-art-atlas-1.4m`, all mapped without omissions |
| **2 views** | Color Planet (8 color lands on a 1,344 × 1,344 map) and Semantic Landscape (5 continents, 24 bilingual regions) |
| **6,194** | searchable bilingual subjects in English and Chinese, plus color names and hex codes |
| **17 + 6** | 17 automated style prompts and 6 curated scene kits |
| **5** | themed worlds, each with a retro game playable in the browser |
| **7** | workshop tools running locally on any sprite or your own image |
| **28** | community tools and resources in the toolbox, with live demos |
| **256** | sprites per Color Planet batch export, packed as one PNG sprite sheet with `manifest.json` |

## What is in it

### The map

All 1,409,404 sprites sit on one zoomable world split into eight lands by average color. Zoom out and the lands fold into a planet. Zoom in and tiles stream in on demand.

<img src="docs/screenshots/en-map.png" alt="The atlas: eight colored lands ringed around a grey island, with the search panel on the left" width="100%" />

### Search

Type a subject or a color in English or Chinese (`slime`, `blue chest`, `#ff4d6d`). Matches gather in front of you, gold dots mark where they live on the map, and any match can fly you there. Up to 256 at a time download as a sprite sheet.

<img src="docs/screenshots/en-search.png" alt="Searching for slime: 6,779 slimes gathered over the planet" width="100%" />

### Explore by meaning (Semantic Landscape)

Switch to Semantic Landscape from the homepage, or open `/en/explore/`, to browse five continents and 24 named regions. Hover to view region borders. Click land to zoom in one level at a time, a sprite for details, or a region name to search its sprites. Try searching for `dungeon chest` and `地牢宝箱`. Pin a subject to compare results across 17 automated style prompts, run image-to-image similarity from any sprite, and export a ranked sprite sheet. Any sprite can jump straight to the Color Planet or the workshop. Search `abandoned mine` to try one of the six curated scene kits covering carts, ores, miners, lamps, and cave creatures.

<img src="docs/screenshots/en-explore.png" alt="Explore five continents and 24 regions by subject" width="100%" />

#### Search modes and optional V3 encoder

The browser defaults to built-in bilingual vocabulary search in **Precise** mode. When a full query matches a dataset subject or recognized alias (such as `slime` or `史莱姆`), results stay locked to that subject. A chosen style can rerank within those matches, and loading the optional encoder leaves exact subject hits intact. Switch to **Explore · more variety** for broader semantic matches across related subjects, or pin a subject manually to keep that filter in either mode.

The results bar labels the active method (**Exact subject**, **Vocabulary search**, or **Model search**). When new results arrive while you inspect the current list, choose **Apply new results** once ready (disabled during a sheet export).

For descriptive English and Chinese phrases, you can opt into the **V3 INT8** encoder (**124.1 MB across five files**). V3 is a self-trained bilingual retrieval text encoder adapted from IBM Granite Embedding 97M Multilingual R2, outputting 256-dimensional vectors aligned to Tom Aarsen's TinyCLIP PixelArt image space. In an Explore build paired with the matching semantic atlas, open **Model & licences → Load local model** and select the five files from one verified V3 INT8 export (`model.int8.onnx`, `model.json`, `config.json`, `tokenizer.json`, `tokenizer_config.json`), or configure a hosted encoder directory at build time for user-initiated downloads. Try `glowing blue mushroom` and check the method badge. Local files stay in the current tab, and vocabulary search remains available whenever the encoder is unloaded or fails. V3 weights are separate from the source repository. The model card and `NOTICE` document the licence and upstream attribution.

#### Retrieval evaluation (240-query frozen benchmark)

<img src="docs/figures/search-results-en.svg" alt="Full-gallery retrieval comparison across Vocabulary Precise, Pure V3, Web V3 Precise, and Web V3 Explore on 240 bilingual queries" width="100%" />

Measured on a frozen v1.0.0 set of 240 independent queries (120 English and 120 Chinese across common, paraphrase, regional, gaming, polysemous, and style/scene categories) over all 1,409,404 sprites:

| Mode | Top-1 hits (/240) | Hit@20 (/240) | P@20 |
| --- | ---: | ---: | ---: |
| Vocabulary Precise (default) | 103 | 125 | 40.33% |
| Pure V3 (full-gallery exact cosine) | 107 | 173 | 36.69% |
| Web V3 Precise | 114 | 174 | 41.83% |
| Web V3 Explore | 107 | 189 | 13.83% |

**Hit@20** counts queries that place at least one target-subject sprite in the top 20 results. **P@20** measures the share of relevant sprites across 20 slots per query, counting unfilled slots as misses.

- **Pure V3 vs. web modes:** Pure V3 ranks all 1,409,404 vectors by raw cosine similarity with no subject rules. Web V3 Precise pairs V3 with exact-subject protection and web reranking, yielding 38 top-1 improvements and 27 regressions relative to Vocabulary Precise (both score 37/40 on common queries). Web V3 Explore widens candidate recall for higher Hit@20 at lower P@20.
- **Latency and limitations:** Measured locally on Windows Chrome, Web V3 Precise end-to-end retrieval ran at **p50 445 ms** and **p95 526 ms** (excluding model download, and separate from raw encoder-only runtime). All metrics reflect this fixed 240-query benchmark rather than general performance on arbitrary queries; complex style combinations and gaming jargon remain known limitations.
- **Bilingual captions (`captions` config):** Full 1,409,404-ID bilingual captions (upstream English from Angais paired with status-tagged Simplified Chinese machine translations from Pixel Atlas) are packaged separately as an optional `captions` config (`data/captions.jsonl.gz`) in the semantic dataset distribution for retrieval and research—separate from the V3 training set and from the `default` map config (which adds no extra columns and packages on its own). Rows are not human-reviewed across the full dataset, a non-null Chinese translation is not guaranteed for every sprite (exact status counts live in `caption-stats.json`), and upstream English captions can also mismatch the sprite. Static Space builds omit these candidates, while the web app can optionally load screened `candidate` items locally.

**Technical documentation:** [V3 model card](hf/model/ROUND3.md) · [Retrieval engine](pipeline/retrieval/README.md) · [Style prompts](pipeline/styles/README.md) · [Semantic dataset card](hf/dataset/README.md) · [Space card](hf/space/README.md)

### Worlds

Themed chapters, each a short piece on pixel-art craft with a small game to play: Bounce, Dungeon, Deep Sea, Neon and Cosmic Horror.

<img src="docs/screenshots/en-dungeon.png" alt="The Dungeon world: torches light a dark map of sprites" width="100%" />

### Workshop

Try color depth, lighting, outlines, palette swaps, upscaling (Scale2x), rotation (RotSprite) and hit effects on any sprite, or on an image of your own. Stack the effects, undo them, and save the result as a PNG. Nothing leaves your browser.

<img src="docs/screenshots/en-workshop.png" alt="The workshop: an apple sprite reduced to 16 colors" width="100%" />

### Toolbox

The workshop's second sheet: pixel-art tools from the community worth knowing about, in three groups (agents and AI workflows, tools, assets and inspiration). The featured ones come with a small working demo of their idea, such as snapping fake AI "pixel art" back onto a real grid. Paid tools say what they cost. Know a good one? [Recommend it](https://github.com/polang233/pixel-atlas/issues/new?template=tool-suggestion.yml).

<img src="docs/screenshots/en-toolbox.png" alt="The toolbox: a snap-to-grid demo beside agent-sprite-forge" width="100%" />

## Get the sprites

| How many | How |
|---|---|
| One | Open a sprite on the map and save it at 16×16, or enlarged 16 times. |
| A batch | Search, then press **Download batch**: up to 256 sprites in one sprite sheet, with a `manifest.json` listing each sprite's dataset index, subject and caption. |
| All of them | Straight from [the dataset on Hugging Face](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m): Parquet shards (about 430 MB) or one 259 MB ZIP. |

```python
from datasets import load_dataset
sprites = load_dataset("Angais/pixel-art-atlas-1.4m", split="train")
```

The *dataset index* shown on the site is the sprite's row in the dataset ZIP (`tokens.npy`, `captions.json`, `objects.json`).

### CLI and agent tools

```sh
npm ci --prefix cli
node cli/pixel-atlas.mjs search "slime" --base public/atlas --limit 12
node cli/pixel-atlas.mjs sheet "地牢宝箱" --base public/atlas --out chests.png
```

See the [CLI reference](cli/README.md), [agent skill](skills/README.md) and [DeepSeek Harness instructions](dsh/README.md). With a semantic atlas, the CLI defaults to vocabulary search. Use `--subject` to lock a label and `--encoder /path/to/web` to opt into V3 for a text search or sheet.

[Build and package dataset, model and Space locally](hf/README.md) · [Translation queue](pipeline/translation/README.md) · [Style labels](pipeline/styles/README.md)

## Run it locally

This repository ships source code only and does not bundle generated atlas tiles, semantic search shards, machine-translated caption files, or V3 model weights. Place compatible packages from their respective release channels under `public/atlas/`, or build them locally from upstream inputs below.

Use Node.js 24 or newer and run these commands from the repository root.

```sh
npm ci
npm run dev
```

For a local atlas, extract the [upstream dataset ZIP](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m) and run the following in a Python environment. The roughly 340 MB color atlas goes into `public/atlas/`; the final argument keeps generated chapter strips separate from the tracked copies.

```sh
python -m pip install -r pipeline/requirements.txt
python pipeline/build_atlas.py "path/to/extracted-zip" public/atlas .local/chapter-strips
```

Keep `pipeline/.cache/layout.npz` for the semantic build. In a checkout using a different source ZIP revision, start with a fresh cache. The color map can run on its own. For Explore, follow the [asset build order](hf/README.md#local-builds) to add the semantic map, search and styles for that same layout.

Before sending a change, run `npm run ci`: it checks formatting and lint with [Biome](https://biomejs.dev), type-checks and builds.

## Licences

| What | Licence |
|---|---|
| Code in this repo (site, pipelines, CLI and skills) | [MPL-2.0](LICENSE) |
| Original Pixel Atlas contributions to the data, including layout, color index, translations and sprite-sheet arrangements | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Optional V3 encoder weights adapted by Pixel Atlas (polang233) | [Apache-2.0](public/licenses/Apache-2.0.txt) · [Model provenance](hf/model/ROUND3.md#provenance) · [Notice](hf/model/NOTICE.txt) |
| TinyCLIP image vectors by [Tom Aarsen](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt/discussions/1), including reorganized and quantized copies | [Apache-2.0](public/licenses/Apache-2.0.txt) · [Notices](public/licenses/NOTICE.txt) |
| Upstream sprites and captions by [Angais](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m#rights-and-provenance) | CC0 to the extent of the rights Angais can waive |

The sprites were generated with Krea 2. CC0 does not override the Krea 2 Community License or the Krea Acceptable Use Policy. Some sprites may resemble existing characters or trademarks, so check before using them commercially.

## Credits

- Project and V3 adaptation by [Pixel Atlas (polang233)](https://github.com/polang233/pixel-atlas). The V3 base and tokenizer come from [IBM Granite](hf/model/ROUND3.md#provenance), with tokenizer ancestry from [OpenAI GPT-OSS](https://huggingface.co/openai/gpt-oss-120b/tree/b5c939de8f754692c1647ca79fbf85e8c1e70f8a).
- Pixel-art image and text embeddings by [Tom Aarsen](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt). [Pixel Search by cfahlgren1](https://huggingface.co/spaces/cfahlgren1/pixel-search) inspired the instant preview interaction.

- Sprites: [Angais/pixel-art-atlas-1.4m](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m)
- Pixel fonts: Fusion Pixel (OFL-1.1, see `public/fonts/OFL-fusion-pixel.txt`), Press Start 2P (OFL-1.1, via Fontsource)

## Citing

If Pixel Atlas helps your work, please cite it. GitHub's "Cite this repository" button reads [`CITATION.cff`](CITATION.cff); the same in BibTeX:

```bibtex
@misc{pixelatlas2026,
  title        = {Pixel Atlas: millions of pixel-art resources, in one place},
  author       = {polang233},
  year         = {2026},
  howpublished = {\url{https://pixelatlas.org}},
  note         = {Source code: \url{https://github.com/polang233/pixel-atlas}}
}
```

Please also credit the sprites' source, [Angais/pixel-art-atlas-1.4m](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m). For retrieval results, record the search index generation and whether you used vocabulary search or the [V3 INT8 export](hf/model/ROUND3.md).

## Feedback

Bugs and ideas are welcome in [issues](https://github.com/polang233/pixel-atlas/issues). Updates are posted on X: [@polang233](https://x.com/polang233).
