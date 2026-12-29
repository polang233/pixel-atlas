---
title: Pixel Atlas
emoji: 🗺️
colorFrom: blue
colorTo: yellow
sdk: static
app_file: index.html
pinned: false
license: mpl-2.0
short_description: Search 1.4 million sprites in English and Chinese
datasets:
- polang233/pixel-atlas-bilingual
- Angais/pixel-art-atlas-1.4m
---

# Pixel Atlas · Semantic Landscape

（**中文速览**　打开就能搜「海洋生物」或 `sea creature`，也可以试试 `something that tells time`。界面默认中文，两种语言都能直接搜。内置词表支持主题和部分描述，想用整句检索可加载 V3。）

[HF Collection](https://huggingface.co/collections/polang233/pixel-atlas) · [Dataset](https://huggingface.co/datasets/polang233/pixel-atlas-bilingual) · [V3 Model](https://huggingface.co/polang233/pixel-atlas-v3) · [Demo Space](https://huggingface.co/spaces/polang233/pixel-atlas-demo)

[Open the demo in English](https://polang233-pixel-atlas-demo.static.hf.space/?lang=en) or select **EN** in the app. Both interfaces accept Chinese and English queries.

Explore **1,409,404 sprites** across five continents and 24 bilingual regions. Try `tomato`, `potato`, or `dungeon chest`. Select a result to find visually similar sprites, pin a subject to compare styles, or search `abandoned mine` for a scene kit. Export individual sprites or a PNG sprite sheet with original dataset IDs.

Try `drgaon` for `dragon`. You can switch back to your original spelling. Precise subject matches load a small sheet with the first 12 sprites ahead of the rest. A labeled subject preview can appear while a longer description is being matched.

![Top ten CLI vocabulary matches for each Chinese query, with English labels for 番茄 / tomato, 土豆 / potato, and 地牢宝箱 / dungeon chest](../../docs/figures/search-examples.png)

![Overview of the semantic landscape in the Pixel Atlas website](../../docs/screenshots/en-explore.png)

Working in Aseprite? [Preview the offline extension](https://pixelatlas.org/en/?utm_source=huggingface#aseprite) or import a downloaded sheet as editable layers.（[在 Aseprite 里离线搜图、取色和分层导入](https://pixelatlas.org/?utm_source=huggingface#aseprite)）

## Search and optional V3

- **Precise** uses the built-in bilingual vocabulary. Full subjects and recognized aliases stay locked to their label, and styles can rerank those matches. **Explore · more variety** broadens the results. If results update while you inspect a list, click **Apply new results**.
- **V3 INT8** encodes whole queries in English and Chinese into the same 256-dimensional space as the sprite vectors. It was trained on both languages. Unfamiliar idioms and combinations of attributes can still be difficult. In the Space, open **Model & licences → Load local model** and select all five files from one verified V3 export (`model.int8.onnx`, `model.json`, `config.json`, `tokenizer.json`, and `tokenizer_config.json`). The main website offers V3 on demand. Try `glowing blue mushroom` and look for **Model search**. The browser falls back to vocabulary search if the model is unloaded or fails.

## Search modes at a glance

![Full-gallery retrieval comparison across Vocabulary Precise, Pure V3, Web V3 Precise, and Web V3 Explore on 240 bilingual queries](../../docs/figures/search-results-en.svg)

Pre-release full-gallery measurements on 240 independent bilingual queries (120 English and 120 Chinese):

| Mode | Top-1 hits (/240) | Hit@20 (/240) | P@20 |
| --- | ---: | ---: | ---: |
| Vocabulary Precise (default) | 103 | 125 | 40.33% |
| Pure V3 (exact cosine, no web rules) | 107 | 173 | 36.69% |
| Web V3 Precise | 114 | 174 | 41.83% |
| Web V3 Explore | 107 | 189 | 13.83% |

**Hit@20** counts queries with at least one target-subject hit in the top 20. **P@20** uses a fixed denominator of 20 per query. Unfilled slots count as misses. Web V3 Precise protects exact subjects (38 top-1 gains and 27 regressions over Vocabulary Precise, with both at 37/40 on common queries) and measured p50 445 ms / p95 526 ms end-to-end on local Windows Chrome (excluding download). Complex style combinations and gaming phrasing remain limited.

## Assets and licences

The public Space bundles sprite tiles, an overview map, and original English captions, which can disagree with the sprite. It includes precomputed results for 6,194 subjects and fetches additional search shards, previews, detailed map tiles, and style suggestions on demand from the [pinned dataset revision](https://huggingface.co/datasets/polang233/pixel-atlas-bilingual/tree/fd3ddd76ef0f890a91b92d15cbfdfafaaa0ade50). Queries run in the browser. V3 weights and the machine-translated captions are separate downloads.

[Color Planet website](https://pixelatlas.org/en/) · [Source code](https://github.com/polang233/pixel-atlas) · [Licences](https://github.com/polang233/pixel-atlas#licences)

Pixel Atlas is an independent project. Sprites come from [Angais](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m) and image vectors come from [Tom Aarsen](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt/discussions/1). Original artwork and derived assets carry separate terms from the source code. See `licenses/NOTICE.txt`.
