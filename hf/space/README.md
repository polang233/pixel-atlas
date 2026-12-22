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
- Angais/pixel-art-atlas-1.4m
---

# Pixel Atlas · Semantic Landscape

Pan across five continents and 24 bilingual regions covering all 1,409,404 sprites from [Angais/pixel-art-atlas-1.4m](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m). Try `dungeon chest` or `地牢宝箱`, pin a subject to compare styles, find visually similar sprites, or try `abandoned mine` for a scene kit. Export a single sprite or a PNG sprite sheet with original dataset IDs, and click **中文** to switch languages.

![Semantic landscape map of 1,409,404 sprites grouped into five continents and 24 bilingual regions](../../docs/screenshots/en-explore.png)

## Quick guide

- **Default search:** Runs locally in your browser with the built-in bilingual vocabulary in **Precise** mode. Full dataset subjects and recognized aliases stay locked to that label, styles can rerank within them, and loading the optional model leaves those exact hits intact. Switch to **Explore · more variety** for wider matches, and click **Apply new results** when an update arrives while you inspect a list.
- **Optional V3 model (124.1 MB, five files):** Open **Model & licences → Load local model** and select `model.int8.onnx`, `model.json`, `config.json`, `tokenizer.json`, and `tokenizer_config.json` from one verified V3 INT8 web export (or configure a hosted encoder URL at build time). Try a descriptive phrase like `glowing blue mushroom` and look for **Model search** in the results bar. Inference stays in the current tab, and vocabulary search takes over if the model is unloaded or fails.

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

---

在五片语义大陆与 24 个双语地区间漫游全库 140 万张像素图：试搜「地牢宝箱」或 `dungeon chest`，锁定主题换画风、图搜图找相似，或搜「废弃矿洞」查看成套场景并导出精灵表。默认在浏览器本机使用内置双语词表（精准模式），完整主题与已收录别名受保护，切到「探索 · 更多变化」可看更宽泛的关联结果。按需试用 V3 INT8（五文件共 124.1 MB）时，在「模型与许可 → 加载本机模型」中一次选齐上述五个校验文件，推理仅在当前标签页完成，异常时自动回退词表检索。上方图表展示了各模式在 240 题固定集上的差异。

[Color Planet site](https://pixelatlas.org/en/) · [Source code](https://github.com/polang233/pixel-atlas) · [Licences](https://github.com/polang233/pixel-atlas#licences)

## Packaging notes

The standalone build bundles sprite tiles, original English captions from Angais (which can occasionally disagree with the rendered sprite), search previews, and the semantic map. A CDN build loads those assets from the configured atlas origin. The [public demo](https://huggingface.co/spaces/polang233/pixel-atlas-demo) bundles sprite tiles, English captions and an overview map. It loads search indexes, previews, detailed map tiles and style suggestions from a pinned dataset revision. The [V3 weights](https://huggingface.co/polang233/pixel-atlas-v3) and [bilingual dataset](https://huggingface.co/datasets/polang233/pixel-atlas-bilingual) are distributed separately from the Space. The dataset’s optional `captions` config covers 1,409,404 sprite IDs for retrieval and research. The website can optionally load screened `candidate` Chinese machine translations locally.

Pixel Atlas is an independent project. Sprites come from [Angais](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m) and image vectors come from [Tom Aarsen](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt/discussions/1). Original artwork and derived assets carry separate terms from the source code. See `licenses/NOTICE.txt`.
