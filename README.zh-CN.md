<p align="center">
  <img src="docs/readme-banner.png" alt="Pixel Atlas · 像素星图 — Every pixel a star" width="100%" />
</p>

# 像素星图 · Pixel Atlas

[English](README.md) · 简体中文

<p>
  <a href="https://pixelatlas.org"><img alt="网站：pixelatlas.org" src="https://img.shields.io/badge/site-pixelatlas.org-ffcc4d?labelColor=07060c" /></a>
  <a href="https://pixelatlas.org"><img alt="1,409,404 张素材" src="https://img.shields.io/badge/%E7%B4%A0%E6%9D%90-1%2C409%2C404-ffd48a?labelColor=07060c" /></a>
  <a href="https://pixelatlas.org"><img alt="6,194 个可搜索主题" src="https://img.shields.io/badge/%E4%B8%BB%E9%A2%98-6%2C194-8ad1ff?labelColor=07060c" /></a>
  <a href="https://pixelatlas.org/#toolbox"><img alt="工具箱收录 28 个社区工具" src="https://img.shields.io/badge/%E5%B7%A5%E5%85%B7%E7%AE%B1-28%20%E4%B8%AA-ffa86b?labelColor=07060c" /></a>
  <a href="https://github.com/polang233/pixel-atlas/stargazers"><img alt="GitHub star 数" src="https://img.shields.io/github/stars/polang233/pixel-atlas?style=flat&label=stars&color=ffcc4d&labelColor=07060c" /></a>
  <a href="https://github.com/polang233/pixel-atlas/commits/main"><img alt="最近更新" src="https://img.shields.io/github/last-commit/polang233/pixel-atlas?label=updated&color=a6e98a&labelColor=07060c" /></a>
  <a href="https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m"><img alt="素材来源：Hugging Face 上的 Angais/pixel-art-atlas-1.4m" src="https://img.shields.io/badge/%F0%9F%A4%97%20sprites-pixel--art--atlas--1.4m-ffd21e" /></a>
  <a href="https://x.com/polang233"><img alt="X：@polang233" src="https://img.shields.io/badge/X-%40polang233-000000?logo=x" /></a>
</p>

**像素星图把 140 万张 16×16 像素素材铺成浏览器里的可搜索地图，面向独立游戏开发者、像素画师、工具开发者与跨语种小图检索研究者。**

按主题、色值或视觉语义找图，锁定主题对比 17 种自动风格提示或图搜图找相近造型，选定后直接在浏览器导出 PNG 精灵表与 `manifest.json`。

**Hugging Face** · [项目合集](https://huggingface.co/collections/polang233/pixel-atlas) · [在线演示](https://huggingface.co/spaces/polang233/pixel-atlas-demo) · [V3 模型](https://huggingface.co/polang233/pixel-atlas-v3) · [双语数据集](https://huggingface.co/datasets/polang233/pixel-atlas-bilingual)

- **双视图体验：** 首页可直接切换**颜色星球**（按平均色排布，附带 5 个可玩的像素小世界、浏览器本地工坊与社区工具箱）和**[语义大陆](https://pixelatlas.org/?v=continent#hero)**（5 片大陆、24 个双语地区）。也可直接打开独立搜图页的[中文版](https://pixelatlas.org/explore/)或[英文版](https://pixelatlas.org/en/explore/)。
- **本地优先检索：** 默认使用内置双语词表与**精准**模式；需要描述短语检索时，可在浏览器本地加载 V3 INT8 编码器，或在部署配置后由用户按需下载。

**三个马上能试的例子**
1. **按主题或色值查图**（颜色星球）：搜 `史莱姆`、`蓝色宝箱` 或 `#ff4d6d`，定位它们在地图上的位置并打包精灵表。
2. **锁定主题换风格**（语义大陆）：搜 `地牢宝箱` 或 `dungeon chest`，锁定主题后切换 17 种自动风格提示，或做图搜图。
3. **成套场景与描述检索**（[独立搜图页](https://pixelatlas.org/explore/)）：搜 `废弃矿洞` 拉出 6 类成套场景之一，或按需加载可选的 V3 INT8 编码器试搜 `雨后发光的蓝色蘑菇`。

<a href="https://x.com/polang233/status/2122038363654103146"><img src="docs/screenshots/video-cover-zh.png" alt="像素星图宣传片：1,409,404 张像素图，按颜色排好" width="100%" /></a>
<p align="center"><a href="https://x.com/polang233/status/2122038363654103146">▶ 在 X 上看 43 秒宣传片</a></p>

> 像素星图是独立项目，原始素材来自上游 [Angais/pixel-art-atlas-1.4m](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m)，与原数据集作者无关。

## 一些数字

| | |
|---:|---|
| **1,409,404** | 张 16×16 原始素材，来自 `Angais/pixel-art-atlas-1.4m`，全部收录无遗漏 |
| **双视图** | 颜色星球（1,344 × 1,344 地图、8 块色系陆地）与语义大陆（5 片大陆、24 个双语地区） |
| **6,194** | 个中英双语主题可搜，同时支持颜色名和十六进制色值 |
| **17 + 6** | 17 种自动风格提示，6 类成套场景 |
| **5** | 个主题世界，每个都有一款直接在浏览器里玩的复古小游戏 |
| **7** | 种工坊工具，可处理任意素材或你自己的图片，全程不上传 |
| **28** | 个社区工具与资源收在工具箱里，精选项目配有上手演示 |
| **256** | 颜色星球单批最多导出 256 张，拼成 PNG 精灵表并附带 `manifest.json` |

## 有什么

### 星图

140 万张素材铺在一张地图上，按平均色分成八块陆地。一直缩小，陆地会合拢成一颗星球。放大时图块一块块加载进来。

<img src="docs/screenshots/zh-map.png" alt="星图：八块彩色陆地围着中间的灰色岛屿，左边是搜索面板" width="100%" />

### 搜索

中英文都能搜，主题或颜色都行（`史莱姆`、`蓝色宝箱`、`#ff4d6d`）。结果会聚到眼前，金色小点标出它们在地图上的家，点一下就能飞过去。一次最多打包下载 256 张。

<img src="docs/screenshots/zh-search.png" alt="搜「史莱姆」：6,779 只史莱姆聚在星球上方" width="100%" />

### 语义大陆

打开首页的[语义大陆](https://pixelatlas.org/?v=continent#hero)或[独立搜图页](https://pixelatlas.org/explore/)，即可按视觉语义漫游 5 片大陆、24 个双语地区。鼠标悬停查看区域边界，点陆地逐级放大，点素材看详情，点地区名搜索该区素材。试试「地牢宝箱」或 `dungeon chest`。点开任意素材，可以锁定主题再切换 17 种自动风格提示、图搜图找相似素材、导出排序后的精灵表，也可以跳回颜色星球定位，或送进共创工坊编辑。输入「废弃矿洞」等 6 类成套场景关键词，可一次拉出矿车、矿石、矿工、照明和洞穴生物。

<img src="docs/screenshots/zh-explore.png" alt="语义大陆按主题展示 5 块陆地和 24 个地区" width="100%" />

#### 检索模式与可选 V3 编码器

网页默认以**精准**模式运行内置双语词表检索。当完整输入命中数据集主题或已收录别名（如 `slime`、`史莱姆`）时，结果受保护并限定在该主题内。所选风格只在主题内调整排序，加载模型后也不会覆盖精准主题结果。想放宽到更多相关主题，可切到**探索 · 更多变化**。手动锁定主题在两种模式下都生效。

结果栏会标明当前检索方式（如「精准主题」「词表检索」或「模型检索」）。操作当前列表时若有新结果到达，可稍后点击「应用新结果」（导出精灵表期间禁用）。

如需处理更长的中英文描述短语，可按需启用 **V3 INT8** 编码器（**五文件合计 124.1 MB**）。V3 是自训练中英检索文本编码器，基于 IBM Granite Embedding 97M Multilingual R2 适配，输出 256 维向量，与 Tom Aarsen 的 TinyCLIP PixelArt 原有图像空间对齐。在配有对应语义图集的语义大陆页面中，打开「模型与许可 → 加载本机模型」，一次选齐同一份已校验 V3 INT8 网页导出的五个文件（`model.int8.onnx`、`model.json`、`config.json`、`tokenizer.json`、`tokenizer_config.json`），或在构建时配置托管模型目录以支持用户按需下载。试搜「雨后发光的蓝色蘑菇」，并在结果栏确认检索方式。本机文件只在当前标签页使用，未加载模型或模型异常时均可继续使用内置词表。V3 权重独立于源码仓库，许可与上游署名见模型卡和 `NOTICE`。

#### 检索评测（240 题冻结集）

<img src="docs/figures/search-results-zh.svg" alt="240 道中英等量独立题全库检索对比：词表精准、纯 V3、网页 V3 精准与网页 V3 探索" width="100%" />

下表记录 v1.0.0 冻结的 240 道中英等量独立题（中英各 120 题，覆盖常用、改写、地区、游戏、多义、风格场景六类）在 1,409,404 张全库上的实测结果：

| 模式 | 首位命中（/240） | Hit@20（/240） | P@20 |
| --- | ---: | ---: | ---: |
| 词表精准（默认） | 103 | 125 | 40.33% |
| 纯 V3（全库精确余弦） | 107 | 173 | 36.69% |
| 网页 V3 精准 | 114 | 174 | 41.83% |
| 网页 V3 探索 | 107 | 189 | 13.83% |

**Hit@20** 统计前 20 条结果里至少出现 1 张目标主题素材的题数。**P@20** 按每题固定 20 个位置计算目标主题占比，缺位计零。

- **纯模型与网页组合的区别：** 纯 V3 直接在全库做 256 维精确余弦排序，不含主题保护与网页重排。网页 V3 精准叠加完整主题与别名保护后，相对词表精准实现首位 38 题改善、27 题退步（常用类两者均为 37/40）。网页 V3 探索放宽约束以换取更高 Hit@20，同时伴随更低的 P@20。
- **耗时与局限：** 在 Windows Chrome 本机测试中，网页 V3 精准端到端检索耗时 **p50 445 ms、p95 526 ms**（不含模型下载，也独立于纯编码推理耗时）。以上指标对应这组固定的 240 题评测集，不能直接等同于任意查询的通用表现；复杂风格组合与游戏俗称表达仍是局限。
- **双语描述（`captions` 配置）：** 可选的 `captions` 配置按 1,409,404 个原图 ID 对齐 Angais 的英文描述和像素星图添加的带状态中文机译。Hugging Face 数据集预览使用 `data/captions.csv.gz`，同一批记录也可下载为 `data/captions.jsonl.gz`。这份检索与研究数据独立于 V3 训练集和可单独打包的 `default` 地图配置。全量条目未经逐条人工审核，不保证每条都有非空中文译文（具体状态统计见包根 `caption-stats.json`），上游英文描述亦可能与图像不符。静态 Space 不附带机译候选，网站可按需在本地加载通过结构检查的 `candidate` 中文条目。

**技术文档：** [V3 模型卡](hf/model/ROUND3.md) · [检索引擎](pipeline/retrieval/README.md) · [风格提示说明](pipeline/styles/README.md) · [语义数据集卡](hf/dataset/README.md) · [Space 说明](hf/space/README.md)

### 世界

几个主题章节，每个讲一点像素画手艺，再配一款小游戏：弹力、地牢、深海、霓虹、克苏鲁。

<img src="docs/screenshots/zh-dungeon.png" alt="地牢世界：火把照亮一片昏暗的素材地图" width="100%" />

### 共创工坊

拿任意一张素材，或者你自己的图片，试试色深、高光、描边、换色、放大（Scale2x）、旋转（RotSprite）和打击感。效果可以叠加、撤销，最后存成 PNG。全程只在你的浏览器里处理。

<img src="docs/screenshots/zh-workshop.png" alt="共创工坊：一张苹果素材压到 16 色" width="100%" />

### 工具箱

共创工坊的第二层，收着社区里值得一看的像素工具和资源，分成 Agent 与 AI 生成、实用工具、素材与灵感三类。精选的几个配了能上手试的小演示，比如把 AI 画的「假像素」吸回真正的网格。收费的都写明了价格。有好用的工具，欢迎[推荐进来](https://github.com/polang233/pixel-atlas/issues/new?template=tool-suggestion.yml)。

<img src="docs/screenshots/zh-toolbox.png" alt="工具箱：把假像素吸回网格的演示，旁边是 agent-sprite-forge" width="100%" />

## 获取素材

| 要多少 | 怎么拿 |
|---|---|
| 一张 | 在星图里点开素材，下载 16×16 原图，或放大 16 倍的版本。 |
| 一批 | 搜索之后点「下载这一批」：最多 256 张拼成一张精灵表，附一份 `manifest.json`，写着每张的数据集序号、主题和描述。 |
| 全部 | 直接去 [Hugging Face 上的原数据集](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m)：Parquet 分片约 430 MB，或一个 259 MB 的 ZIP。 |

```python
from datasets import load_dataset
sprites = load_dataset("Angais/pixel-art-atlas-1.4m", split="train")
```

网站上显示的「数据集序号」，就是这张素材在原数据集 ZIP 里的行号（对应 `tokens.npy`、`captions.json`、`objects.json`）。

### 命令行和技能

```sh
npm ci --prefix cli
node cli/pixel-atlas.mjs search "史莱姆" --limit 12
node cli/pixel-atlas.mjs sheet "地牢宝箱" --out chests.png
```

CLI 默认使用公开的 v2 图集和内置词表。使用本地图集时加上 `--base public/atlas`。用 `--subject` 锁定标签，或给文本检索和精灵表命令加上 `--encoder 模型目录` 试用 V3。[命令行用法](cli/README.zh-CN.md) · [通用智能体技能](skills/README.md) · [DSH 安装说明](dsh/README.md)

[本地构建与打包数据集、模型与 Space](hf/README.md) · [分批翻译](pipeline/translation/README.md) · [风格标签](pipeline/styles/README.md)

## 本地运行

本仓库仅分发源码，不附带生成的图集瓦片、语义检索分片、机译描述包或 V3 模型权重。可将各自发布渠道中兼容的数据包放到 `public/atlas/` 下，或按以下步骤从上游素材本地构建。

使用 Node.js 24 或更新版本，在仓库根目录运行以下命令。

```sh
npm ci
npm run dev
```

如需本地图集，先解压[上游数据集 ZIP](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m)，再在 Python 环境中运行以下命令。约 340 MB 的颜色图集写入 `public/atlas/`，最后一个参数将生成的章节图条存到独立目录。

```sh
python -m pip install -r pipeline/requirements.txt
python pipeline/build_atlas.py "path/to/extracted-zip" public/atlas .local/chapter-strips
```

保留 `pipeline/.cache/layout.npz` 供语义资源构建使用。切换上游 ZIP 修订版本时，请从新的布局缓存开始。颜色星球可以独立运行。使用语义大陆时，按[资源生成顺序](hf/README.md#local-builds)补齐与同一布局匹配的语义地图、检索索引和风格资源。

提交改动前请跑一遍 `npm run ci`：用 [Biome](https://biomejs.dev) 检查格式和代码，再做类型检查和构建。

## 许可

| 内容 | 许可 |
|---|---|
| 本仓库的代码（网站、数据管线、CLI 和技能） | [MPL-2.0](LICENSE) |
| 像素星图新增的原创数据，包括布局、色彩索引、翻译和精灵表编排 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| 像素星图（polang233）适配的可选 V3 编码器权重 | [Apache-2.0](public/licenses/Apache-2.0.txt) · [模型来源](hf/model/ROUND3.md#provenance) · [声明](hf/model/NOTICE.txt) |
| [Tom Aarsen 的 TinyCLIP 图像向量](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt/discussions/1)及其重排、量化副本 | [Apache-2.0](public/licenses/Apache-2.0.txt) · [第三方声明](public/licenses/NOTICE.txt) |
| [Angais](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m#rights-and-provenance) 的上游素材和描述 | CC0，以 Angais 有权放弃的权利为限 |

素材由 Krea 2 生成。CC0 不能替代 Krea 2 社区许可和 Krea 使用政策。个别素材可能接近已有角色或商标，商用前请自查。

## 致谢

- 项目与 V3 适配由[像素星图（polang233）](https://github.com/polang233/pixel-atlas)完成。V3 底座与 tokenizer 来自 [IBM Granite](hf/model/ROUND3.md#provenance)，IBM 的 tokenizer 源自 [OpenAI GPT-OSS](https://huggingface.co/openai/gpt-oss-120b/tree/b5c939de8f754692c1647ca79fbf85e8c1e70f8a)。
- 图像和文本向量来自 [Tom Aarsen 的 TinyCLIP](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt)。即时预览的交互灵感来自 [cfahlgren1 的 Pixel Search](https://huggingface.co/spaces/cfahlgren1/pixel-search)。

- 素材：[Angais/pixel-art-atlas-1.4m](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m)
- 像素字体：Fusion Pixel（OFL-1.1，见 `public/fonts/OFL-fusion-pixel.txt`）、Press Start 2P（OFL-1.1，经 Fontsource）

## 引用

如果像素星图对你的工作有帮助，欢迎引用。GitHub 仓库页的「Cite this repository」按钮读取 [`CITATION.cff`](CITATION.cff)，BibTeX 见[英文 README](README.md#citing)。也请一并注明素材来源 [Angais/pixel-art-atlas-1.4m](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m)。引用检索结果时，请记录索引代次，以及使用的是词表检索还是 [V3 INT8 导出包](hf/model/ROUND3.md)。

## 反馈

问题和想法欢迎提到 [Issues](https://github.com/polang233/pixel-atlas/issues)，更新会发在 X：[@polang233](https://x.com/polang233)。
