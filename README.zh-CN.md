<p align="center">
  <a href="https://pixelatlas.org/?utm_source=github"><img src="public/social-card.png" alt="Pixel Atlas · 像素星图" width="100%" /></a>
</p>

<p align="center">
  <a href="https://pixelatlas.org/?utm_source=github"><img src="docs/links/website.svg" alt="Pixel Atlas 官网" /></a>&nbsp;
  <a href="https://huggingface.co/collections/polang233/pixel-atlas"><img src="docs/links/hugging-face.svg" alt="Hugging Face 合集" /></a>&nbsp;
  <a href="aseprite/README.zh-CN.md"><img src="docs/links/aseprite.svg" alt="Pixel Atlas for Aseprite" /></a>&nbsp;
  <a href="https://polang233.itch.io/pixel-atlas-for-aseprite"><img src="docs/links/itch.svg" alt="在 itch.io 免费下载" /></a>
</p>

<p align="center">
  <a href="https://pixelatlas.org/explore/?utm_source=github"><img src="docs/badges/sprites.svg" alt="1,409,404 sprites" /></a>&nbsp;<a href="https://pixelatlas.org/explore/?utm_source=github"><img src="docs/badges/subjects.svg" alt="6,194 subjects" /></a>
  <a href="https://huggingface.co/collections/polang233/pixel-atlas" title="V3 模型与双语数据集累计下载次数之和"><img src="docs/badges/downloads.svg" alt="Hugging Face 累计下载" /></a>&nbsp;<a href="https://github.com/polang233/pixel-atlas/stargazers"><img src="docs/badges/stars.svg" alt="GitHub Stars" /></a>
</p>

<p align="center">
  <a href="README.md#quick-start">English</a> · <a href="#命令行和技能">开发工具</a> · <a href="#许可">素材许可</a>
</p>

**用中文或英文搜 16×16 像素素材。** 挑一张喜欢的图，找相似款、换画风，或导出带坐标的 PNG 精灵表。

试搜 [番茄](https://pixelatlas.org/explore/?q=番茄&utm_source=github)、[地牢宝箱](https://pixelatlas.org/explore/?q=地牢宝箱&utm_source=github)，或点下图打开[废弃矿洞](https://pixelatlas.org/explore/?q=废弃矿洞&kit=1&utm_source=github)，一次挑齐矿车、矿石和照明道具。

[![官网实拍，废弃矿洞成套搜索和素材导出](docs/screenshots/zh-mine.png)](https://pixelatlas.org/explore/?q=废弃矿洞&kit=1&utm_source=github)

直接打开即可搜索。想试试[发光的蓝蘑菇](https://pixelatlas.org/explore/?q=发光的蓝蘑菇&utm_source=github)这样的描述，可在「模型与许可」里下载并缓存 [V3 双语模型](https://huggingface.co/polang233/pixel-atlas-v3)（约 124 MB）。

[在线演示](https://huggingface.co/spaces/polang233/pixel-atlas-demo) · [双语机译数据集](https://huggingface.co/datasets/polang233/pixel-atlas-bilingual) · [AI 生成素材来源与许可](#许可)

<details>
<summary>6,194 个双语主题 · 17 种画风 · 6 类场景 · 查看全部数据</summary>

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

</details>

## 在 Aseprite 里搜图

想看看哪只宝箱更适合这间地牢？深色面板右侧显示 **7 倍素材大图**，底部显示当前图层和帧的画布局部。金色角标框住将要替换的 16×16 区域。

单击缩略图，按 **R** 开始原位试换。按 **F** 留下最多三个候选，用 **1、2、3** 在画布上切换，空格看原图。回车保留眼前的效果，Esc 取消。确认后一次撤销就能复原。

**11.8 MiB** 基础包自带 53,648 张离线素材，覆盖 6,194 个主题。需要全部 1,409,404 张时再加装完整图库。通过「关于 → 查看更新」下载新版，直接覆盖可保留收藏和显示比例。

[在 itch.io 免费下载](https://polang233.itch.io/pixel-atlas-for-aseprite) · [安装与更新](aseprite/README.zh-CN.md) · [Aseprite 官方社区讨论](https://community.aseprite.org/t/pixel-atlas-for-aseprite-free-offline-sprite-search-in-english-and-chinese/29399) · [宝箱示例](public/aseprite-shots/vault.aseprite) · [交互教程](https://pixelatlas.org/?utm_source=github&lesson=swap#aseprite)

[![在 Aseprite 的同一图层上比较不同宝箱](docs/screenshots/aseprite/zh-swap.gif)](aseprite/README.zh-CN.md)

## 两种逛法

<a id="搜索"></a>
<a id="语义大陆"></a>

| [按颜色逛星球](https://pixelatlas.org/?utm_source=github) | [按主题逛大陆](https://pixelatlas.org/explore/?utm_source=github) |
|---|---|
| [![颜色星球](docs/screenshots/zh-map.png)](https://pixelatlas.org/?utm_source=github) | [![语义大陆](docs/screenshots/zh-explore.png)](https://pixelatlas.org/explore/?utm_source=github) |
| 输 `#ff4d6d` 找同色系，点素材飞到它的位置。 | 点地名进入分区，锁定主题后比较 17 种画风。 |

精准模式优先匹配主题和别名，探索模式会展示更多关联结果。试试把 `dragon` 拼成 [drgaon](https://pixelatlas.org/explore/?q=drgaon)，或搜 [purpel poiton](https://pixelatlas.org/explore/?q=purpel%20poiton)。网页会提示纠正后的英文，也可以点「仍搜」保留原词。有多种可能的拼法时会尽量保留原文。

搜「番茄」这样的主题时，官网和 HF 演示优先加载前 12 张。搜 `glowing blue dragon` 等描述时，等待期间可能先出现标有「主题预览」的图片，再显示完整搜索结果。

<details>
<summary>查看全库评测图与数据</summary>

<img src="docs/figures/search-results-zh.svg" alt="240 道中英等量独立题全库检索对比：词表精准、纯 V3、网页 V3 精准与网页 V3 探索" width="100%" />

v1.0.0 全库评测使用 240 道冻结题，中英文各 120 道。网页精准模式启用 V3 后，前 20 条至少命中一次的题数从 **125/240** 升到 **174/240**。

**Hit@20** 统计前 20 条结果里至少出现 1 张目标主题素材的题数。**P@20** 按每题固定 20 个位置计算目标主题占比，缺位计零。

[完整评测与局限](hf/model/ROUND3.md) · [检索引擎](pipeline/retrieval/README.md) · [风格提示](pipeline/styles/README.md) · [数据集与机译状态](hf/dataset/README.md) · [Space 说明](hf/space/README.md)

双语数据集的 `captions` 配置按原图 ID 对齐英文描述与带状态的简体中文机译。全部 1,409,404 条均有机译，其中 13,872 条标为待复核。下载格式和统计见[数据集卡](hf/dataset/README.md)。

</details>

### 世界

5 个带小游戏的主题世界。共创工坊可以在浏览器本地叠加、撤销色深、描边、换色等 7 种效果，再存为 PNG。[工具箱](https://pixelatlas.org/#toolbox)收录 28 个社区工具与资源，精选工具带可操作演示。

<a id="共创工坊"></a>
<a id="工具箱"></a>

| 共创工坊 | 工具箱 |
| --- | --- |
| ![苹果素材降色预览](docs/screenshots/zh-workshop.png) | ![社区工具与像素网格演示](docs/screenshots/zh-toolbox.png) |

[43 秒宣传片（X）](https://x.com/polang233/status/2122038363654103146) · [推荐工具](https://github.com/polang233/pixel-atlas/issues/new?template=tool-suggestion.yml)

## 获取素材

| 要多少 | 怎么拿 |
|---|---|
| 一张 | 在星图里点开素材，下载 16×16 原图，或放大 16 倍的版本。 |
| 一批 | 搜索之后点「下载这一批」：最多 256 张拼成一张精灵表，附一份 `manifest.json`，写着每张的数据集序号、主题和描述。 |
| 全部 | 直接去 [Hugging Face 上的原数据集](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m)：Parquet 分片约 430 MB，或一个 259 MB 的 ZIP。 |

<details>
<summary>用 Python 读取完整图库</summary>

```python
from datasets import load_dataset
sprites = load_dataset("Angais/pixel-art-atlas-1.4m", split="train")
```

网站上显示的「数据集序号」，就是这张素材在原数据集 ZIP 里的行号（对应 `tokens.npy`、`captions.json`、`objects.json`）。

</details>

### 命令行和技能

| 想做什么 | 入口 |
|---|---|
| 在 DSH 侧栏选一组素材，打开官网继续搜 | [DSH 插件与实拍](dsh/plugin/README.md) |
| 让智能体找图、选图和导出 | [Agent Skill](skills/README.md) · [DSH 技能](dsh/README.md) |
| 在聊天中返回 PNG 和坐标 | [MCP 服务](mcp/README.md) |
| 在脚本里搜图，保存第一张图片 | [Python 和 JavaScript 示例](examples/README.md) |

在仓库根目录运行，需要 Node.js 24+。Python 示例还需要 Python 3.9+，两者都调用同一个 CLI。

```sh
npm ci --prefix cli
node examples/search.mjs "tomato" --limit 3
python3 examples/search.py "番茄" --out tomato.png
```

[命令行用法与可选 V3](cli/README.zh-CN.md) · [本地打包](hf/README.md) · [翻译队列](pipeline/translation/README.md) · [风格标签](pipeline/styles/README.md)

<details>
<summary>查看 DSH 侧栏和中英文搜图实拍</summary>

![DSH Web 侧栏中的像素星图](docs/screenshots/dsh-panel.png)
![命令行词表搜番茄、土豆和地牢宝箱的前十张图片](docs/figures/search-examples.png)

</details>

## 本地运行

<details>
<summary>源码启动、生成图集与检查</summary>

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

</details>

## 许可

像素星图是独立项目。原始素材来自 [Angais](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m)，项目与上游作者无隶属关系。

| 内容 | 许可 |
|---|---|
| 本仓库的代码（网站、数据管线、CLI、MCP、Aseprite 与 DSH 插件和技能） | [MPL-2.0](LICENSE) |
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
