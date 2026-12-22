# Pixel Atlas · 像素星图

[![打开官网](https://img.shields.io/badge/%E6%89%93%E5%BC%80%E5%AE%98%E7%BD%91-pixelatlas.org-ffcc4d?style=for-the-badge)](https://pixelatlas.org/)
[![Hugging Face 合集](https://img.shields.io/badge/Hugging_Face-Collection-ffd21e?style=for-the-badge&logo=huggingface&logoColor=000000)](https://huggingface.co/collections/polang233/pixel-atlas)

[简体中文完整指南](README.zh-CN.md) · [English quick start](#quick-start) · [Search in English](https://pixelatlas.org/en/explore/)

### 有什么用？

做游戏、画图标，或给自己的像素画找参考。在 **1,409,404 张 16×16 素材**里用中文或英文搜图，按颜色、主题和画风挑选，导出 PNG 精灵表和坐标文件。

### 怎么用？

1. [打开搜图页](https://pixelatlas.org/explore/)，试试 [番茄](https://pixelatlas.org/explore/?q=番茄)、[土豆](https://pixelatlas.org/explore/?q=土豆) 或 [地牢宝箱](https://pixelatlas.org/explore/?q=地牢宝箱)。
2. 点一张图找相似款，或锁定主题换画风。想凑齐一套道具，可以试试[废弃矿洞](https://pixelatlas.org/explore/?q=废弃矿洞&kit=1)。
3. 保存单张 PNG，或选中多张一起导出精灵表和坐标。

**可选模型**　打开即可搜图。想试试[发光的蓝蘑菇](https://pixelatlas.org/explore/?q=发光的蓝蘑菇)这样的描述，可在「模型与许可」里点「下载并缓存」，启用 [V3 双语模型](https://huggingface.co/polang233/pixel-atlas-v3)（约 124 MB）。

![番茄、土豆、地牢宝箱三个中文关键词用命令行默认词表检索的前十张实图，附英文标签](docs/figures/search-examples.png)

## Quick start

[Search 1.4 million sprites](https://pixelatlas.org/en/explore/) in English or Chinese. Try [tomato](https://pixelatlas.org/en/explore/?q=tomato), [potato](https://pixelatlas.org/en/explore/?q=potato) or [dungeon chest](https://pixelatlas.org/en/explore/?q=dungeon+chest). Pin a subject, compare styles and export a PNG sprite sheet with its coordinates. The examples above show the top ten CLI vocabulary matches for each Chinese query.

For longer descriptions, try [glowing blue mushroom](https://pixelatlas.org/en/explore/?q=glowing+blue+mushroom) with **Model & licences → Download and save**. The optional V3 encoder runs in your browser.

[Demo](https://huggingface.co/spaces/polang233/pixel-atlas-demo) · [V3 model](https://huggingface.co/polang233/pixel-atlas-v3) · [Bilingual dataset](https://huggingface.co/datasets/polang233/pixel-atlas-bilingual) · [CLI](#cli-and-agent-tools)

## Two ways to explore

<a id="search"></a>

[Color Planet](https://pixelatlas.org/en/) lays out sprites by average color. Try `slime`, `blue chest`, or `#ff4d6d` and click a match to fly to its map location.

<img src="docs/screenshots/en-map.png" alt="Color Planet and its eight color lands with the search panel open" width="100%" />

### Explore by meaning (Semantic Landscape)

[Semantic Landscape](https://pixelatlas.org/en/?v=continent#hero) groups sprites by subject. Hover to see region boundaries, click the land to zoom, or click a region name to search. Pin a subject to compare 17 automated style prompts, or try `abandoned mine` / `废弃矿洞` for a kit with carts, ores and lighting.

![Five continents on the semantic map with search and filters](docs/screenshots/en-explore.png)

**Precise** prioritizes subjects and known aliases. **Explore** widens the search. Try [drgaon](https://pixelatlas.org/en/explore/?q=drgaon) or [purpel poiton](https://pixelatlas.org/en/explore/?q=purpel%20poiton). The web search shows the correction and lets you search the original spelling. Ambiguous words may stay unchanged.

For a subject like `tomato`, the site and Space can show the first 12 sprites while the rest load. For longer phrases, a labeled subject preview may appear while the full search runs.

On 240 bilingual queries against the full gallery, enabling V3 in Precise mode raised top-20 subject hits from **125 to 174**. [Evaluation and limitations](hf/model/ROUND3.md) · [Bilingual captions and machine translation quality](hf/dataset/README.md)

### Worlds

<details>
<summary>Five games, seven workshop tools and 28 community resources</summary>

Five themed worlds come with playable retro games. The browser-local workshop has seven effects, including color depth, outlines, and palette swaps. The [toolbox](https://pixelatlas.org/en/#toolbox) lists 28 community resources and features interactive demos.

<a id="workshop"></a>
<a id="toolbox"></a>

| Workshop | Toolbox |
| --- | --- |
| ![Reducing an apple sprite to 16 colors](docs/screenshots/en-workshop.png) | ![Community tools and snap-to-grid demo](docs/screenshots/en-toolbox.png) |

[43-second trailer (X)](https://x.com/polang233/status/2121321754799038615) · [Suggest a tool](https://github.com/polang233/pixel-atlas/issues/new?template=tool-suggestion.yml)

</details>

## Get the sprites

| How many | How |
|---|---|
| One | Open a sprite on the map and save it at 16×16, or enlarged 16 times. |
| A batch | Search, then press **Download batch**: up to 256 sprites in one sprite sheet, with a `manifest.json` listing each sprite's dataset index, subject and caption. |
| All of them | Straight from [the dataset on Hugging Face](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m): Parquet shards (about 430 MB) or one 259 MB ZIP. |

<details>
<summary>Load the full sprite dataset in Python</summary>

```python
from datasets import load_dataset
sprites = load_dataset("Angais/pixel-art-atlas-1.4m", split="train")
```

The *dataset index* shown on the site is the sprite's row in the dataset ZIP (`tokens.npy`, `captions.json`, `objects.json`).

</details>

### CLI and agent tools

<details>
<summary>Export a sprite sheet from the command line</summary>

```sh
npm ci --prefix cli
node cli/pixel-atlas.mjs search "slime" --limit 12
node cli/pixel-atlas.mjs sheet "地牢宝箱" --out chests.png
```

See the [CLI reference](cli/README.md), [agent skill](skills/README.md) and [DeepSeek Harness instructions](dsh/README.md). The CLI uses the public v2 atlas and vocabulary search by default. For a local atlas, add `--base public/atlas`. Use `--subject` to lock a label and `--encoder /path/to/web` to opt into V3 for a text search or sheet.

[Build and package dataset, model and Space locally](hf/README.md) · [Translation queue](pipeline/translation/README.md) · [Style labels](pipeline/styles/README.md)

</details>

## Run it locally

<details>
<summary>Start from source, build the atlas, and run checks</summary>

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

</details>

## Licences

Pixel Atlas is an independent project using upstream sprites from [Angais](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m).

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

<details>
<summary>BibTeX and attribution</summary>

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

</details>

## Feedback

Bugs and ideas are welcome in [issues](https://github.com/polang233/pixel-atlas/issues). Updates are posted on X: [@polang233](https://x.com/polang233).
