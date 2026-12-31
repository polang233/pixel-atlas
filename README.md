<p align="center">
  <a href="https://pixelatlas.org/?utm_source=github"><img src="public/social-card.png" alt="Pixel Atlas · 像素星图" width="100%" /></a>
</p>

<p align="center">
  <a href="https://pixelatlas.org/?utm_source=github"><img src="docs/links/website.svg" alt="Pixel Atlas 官网" /></a>&nbsp;
  <a href="https://huggingface.co/collections/polang233/pixel-atlas"><img src="docs/links/hugging-face.svg" alt="Hugging Face 合集" /></a>&nbsp;
  <a href="aseprite/README.md"><img src="docs/links/aseprite.svg" alt="Pixel Atlas for Aseprite" /></a>&nbsp;
  <a href="https://polang233.itch.io/pixel-atlas-for-aseprite"><img src="docs/links/itch.svg" alt="Download free on itch.io" /></a>
</p>

<p align="center">
  <a href="https://pixelatlas.org/explore/?utm_source=github"><img src="docs/badges/sprites.svg" alt="1,409,404 sprites" /></a>&nbsp;<a href="https://pixelatlas.org/explore/?utm_source=github"><img src="docs/badges/subjects.svg" alt="6,194 subjects" /></a>
  <a href="https://huggingface.co/collections/polang233/pixel-atlas" title="V3 模型与双语数据集累计下载次数之和"><img src="docs/badges/downloads.svg" alt="Hugging Face 累计下载" /></a>&nbsp;<a href="https://github.com/polang233/pixel-atlas/stargazers"><img src="docs/badges/stars.svg" alt="GitHub Stars" /></a>
</p>

<p align="center">
  <a href="README.zh-CN.md">简体中文</a> · <a href="#quick-start">English</a> · <a href="#cli-and-agent-tools">Developer tools</a>
</p>

**用中文或英文搜 16×16 像素素材。** 挑一张喜欢的图，找相似款、换画风，或导出带坐标的 PNG 精灵表。

试搜 [番茄](https://pixelatlas.org/explore/?q=番茄&utm_source=github)、[地牢宝箱](https://pixelatlas.org/explore/?q=地牢宝箱&utm_source=github)，或点下图打开[废弃矿洞](https://pixelatlas.org/explore/?q=废弃矿洞&kit=1&utm_source=github)，一次挑齐矿车、矿石和照明道具。

[![官网实拍，废弃矿洞成套搜索和素材导出](docs/screenshots/zh-mine.png)](https://pixelatlas.org/explore/?q=废弃矿洞&kit=1&utm_source=github)

## Quick start

[Search the atlas](https://pixelatlas.org/en/explore/?utm_source=github) in English or Chinese. Try [dungeon chest](https://pixelatlas.org/en/explore/?q=dungeon+chest&utm_source=github) or [build a mining kit](https://pixelatlas.org/en/explore/?q=abandoned+mine&kit=1&utm_source=github). Choose a sprite, find visual variants and export a sheet with pixel coordinates. The 16×16 sprites are [AI-generated and published by Angais](#licences).

For descriptions like [glowing blue mushroom](https://pixelatlas.org/en/explore/?q=glowing+blue+mushroom&utm_source=github), try **Model & licences → Download and save**. The optional [V3 encoder](https://huggingface.co/polang233/pixel-atlas-v3) runs in your browser (124 MB).

[Demo](https://huggingface.co/spaces/polang233/pixel-atlas-demo) · [Bilingual dataset with machine translations](https://huggingface.co/datasets/polang233/pixel-atlas-bilingual) · [Python and JavaScript](examples/README.md) · [MCP](mcp/README.md) · [Agent Skill](skills/README.md) · [DSH](dsh/README.md)

## Pixel Atlas for Aseprite

Try three treasure chests in the same scene. The dark browser keeps a **7× preview** beside the grid and shows the current layer and frame below. Gold corners mark the 16×16 area you can replace.

Click a thumbnail and press **R** to try it on the canvas. Press **F** to pin up to three choices, then **1**, **2** or **3** to switch between them. Space shows the original. Enter keeps the visible result, Esc cancels and one undo restores the previous artwork.

The **11.8 MiB** extension includes 53,648 offline sprites across 6,194 subjects. Add the optional library for all 1,409,404 sprites. **About → Releases** opens the manual update page. Install new versions over the old extension to keep your favorites and thumbnail size.

[Download free on itch.io](https://polang233.itch.io/pixel-atlas-for-aseprite) · [Install and update](aseprite/README.md) · [Discuss on Aseprite Community](https://community.aseprite.org/t/pixel-atlas-for-aseprite-free-offline-sprite-search-in-english-and-chinese/29399) · [Try the vault scene](public/aseprite-shots/vault.aseprite) · [Interactive guide](https://pixelatlas.org/en/?utm_source=github&lesson=swap#aseprite)

[![Comparing treasure chests on the same layer in Aseprite](docs/screenshots/aseprite/en-swap.gif)](aseprite/README.md)

## Two ways to explore

<a id="search"></a>
<a id="explore-by-meaning-semantic-landscape"></a>

| [Color Planet](https://pixelatlas.org/en/?utm_source=github) | [Semantic Landscape](https://pixelatlas.org/en/explore/?utm_source=github) |
|---|---|
| [![Color Planet](docs/screenshots/en-map.png)](https://pixelatlas.org/en/?utm_source=github) | [![Semantic Landscape](docs/screenshots/en-explore.png)](https://pixelatlas.org/en/explore/?utm_source=github) |
| Search `#ff4d6d` and jump to a sprite on the map. | Pick a region and pin a subject to compare 17 styles. |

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

| Workflow | Start here |
|---|---|
| Search from a sidebar | [DSH plugin and screenshot](dsh/plugin/README.md) |
| Ask an agent to find and export sprites | [Agent Skill](skills/README.md) · [DSH skill](dsh/README.md) |
| Get inline PNGs and a sheet of selected cells | [MCP server](mcp/README.md) |
| Search from a script and save the first match | [Python and JavaScript examples](examples/README.md) |

Run from a checkout with Node.js 24+. Both examples use the CLI. The Python example also needs Python 3.9+.

```sh
npm ci --prefix cli
node examples/search.mjs "tomato" --limit 3
python3 examples/search.py "番茄" --out tomato.png
```

[CLI reference and optional V3](cli/README.md) · [Local builds](hf/README.md) · [Translation queue](pipeline/translation/README.md) · [Style labels](pipeline/styles/README.md)

<details>
<summary>See the DSH panel and CLI results</summary>

[![Abandoned mine kit in the English web app](docs/screenshots/en-mine.png)](https://pixelatlas.org/en/explore/?q=abandoned+mine&kit=1&utm_source=github)
![Pixel Atlas in DeepSeek Harness Web](docs/screenshots/dsh-panel.png)
![Top ten CLI matches for tomato, potato and dungeon chest in Chinese](docs/figures/search-examples.png)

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
| Code in this repo (site, pipelines, CLI, MCP, Aseprite and DSH plugins, and skills) | [MPL-2.0](LICENSE) |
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
