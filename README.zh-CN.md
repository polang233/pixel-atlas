# 像素星图 · Pixel Atlas

[![打开官网](https://img.shields.io/badge/%E6%89%93%E5%BC%80%E5%AE%98%E7%BD%91-pixelatlas.org-ffcc4d?style=for-the-badge)](https://pixelatlas.org/)
[![Hugging Face 合集](https://img.shields.io/badge/Hugging_Face-Collection-ffd21e?style=for-the-badge&logo=huggingface&logoColor=000000)](https://huggingface.co/collections/polang233/pixel-atlas)

[English](README.md)

### 有什么用？

做游戏、画图标，或给自己的像素画找参考。在 **1,409,404 张 16×16 素材**里用中文或英文搜图，按颜色、主题和画风挑选，导出 PNG 精灵表和坐标文件。

### 怎么用？

1. [打开搜图页](https://pixelatlas.org/explore/)，试试 [番茄](https://pixelatlas.org/explore/?q=番茄)、[土豆](https://pixelatlas.org/explore/?q=土豆) 或 [地牢宝箱](https://pixelatlas.org/explore/?q=地牢宝箱)。
2. 点一张图找相似款，或锁定主题换画风。想凑齐一套道具，可以试试[废弃矿洞](https://pixelatlas.org/explore/?q=废弃矿洞&kit=1)。
3. 保存单张 PNG，或选中多张一起导出精灵表和坐标。

**可选模型**　打开即可搜图。想试试[发光的蓝蘑菇](https://pixelatlas.org/explore/?q=发光的蓝蘑菇)这样的描述，可在「模型与许可」里点「下载并缓存」，启用 [V3 双语模型](https://huggingface.co/polang233/pixel-atlas-v3)（约 124 MB）。

![番茄、土豆、地牢宝箱三个中文关键词用命令行默认词表检索的前十张实图，附英文标签](docs/figures/search-examples.png)

[在线演示](https://huggingface.co/spaces/polang233/pixel-atlas-demo) · [双语数据集](https://huggingface.co/datasets/polang233/pixel-atlas-bilingual) · [使用示例](#命令行和技能)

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

## 两种逛法

<a id="搜索"></a>

[颜色星球](https://pixelatlas.org/)按平均颜色排列素材。试搜 `史莱姆`、`蓝色宝箱` 或 `#ff4d6d`，点结果跳到素材在地图上的位置。

<img src="docs/screenshots/zh-map.png" alt="颜色星球的八块色系陆地和搜索面板" width="100%" />

### 语义大陆

[语义大陆](https://pixelatlas.org/?v=continent#hero)按主题分区。悬停查看边界，点区域缩放或点地区名搜该区。锁定主题可以比较 17 种自动风格提示。搜 `废弃矿洞` / `abandoned mine` 可看矿车、矿石和照明等成套素材。

![五片语义大陆、搜索栏和筛选入口](docs/screenshots/zh-explore.png)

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

```sh
npm ci --prefix cli
node cli/pixel-atlas.mjs search "史莱姆" --limit 12
node cli/pixel-atlas.mjs sheet "地牢宝箱" --out chests.png
```

CLI 默认使用公开的 v2 图集和内置词表。使用本地图集时加上 `--base public/atlas`。用 `--subject` 锁定标签，或给文本检索和精灵表命令加上 `--encoder 模型目录` 试用 V3。[命令行用法](cli/README.zh-CN.md) · [通用智能体技能](skills/README.md) · [DSH 安装说明](dsh/README.md)

[本地构建与打包数据集、模型与 Space](hf/README.md) · [分批翻译](pipeline/translation/README.md) · [风格标签](pipeline/styles/README.md)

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
