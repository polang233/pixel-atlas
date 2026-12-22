# Pixel Atlas 命令行

[English](README.md)

## 从零安装

1. 获取包含此 CLI 的 [Pixel Atlas 完整源码](https://github.com/polang233/pixel-atlas)，用 Node.js 24 或更新版本，在源码根目录打开终端。
2. 运行 `npm ci --prefix cli` 安装 CLI 依赖。Windows PowerShell 使用 `npm.cmd ci --prefix cli`。运行 `node cli/pixel-atlas.mjs --help` 查看命令。
3. 要体验 V3 检索，请向发布方获取配套图集，或按[图集与索引准备说明](../hf/README.md#local-builds)从源数据生成。以下示例假定图集位于 `public/atlas`。源码本身不含图集文件。

图集根目录需要 `meta.json` 和 `semantic/search/manifest.json`。清单指定的版本目录也应位于 `semantic/search/` 下。精灵元数据和 PNG 导出还需要 `subjects.json` 和 `cap/`，导出 PNG 还需要 `l2/` 原尺寸瓦片。

## 检索与导出

以下命令可在 PowerShell 和 POSIX Shell 使用。带空格的短语和路径用引号括起。

```sh
node cli/pixel-atlas.mjs search "glowing blue mushroom" --base public/atlas --limit 12
node cli/pixel-atlas.mjs search "地牢宝箱" --style dungeon --base public/atlas
node cli/pixel-atlas.mjs search "深海生物" --style ocean --base public/atlas
node cli/pixel-atlas.mjs search --subject "slime" --base public/atlas
node cli/pixel-atlas.mjs sheet "地牢宝箱" --style dungeon --base public/atlas --columns 4 --out "exports/dungeon chests.png"
```

把下面的 `123` 换成检索结果中的 `cell`，并沿用同一个图集。`cell` 是图集位置，`get` 和精灵表清单中的 `id` 是原始数据集编号。

```sh
node cli/pixel-atlas.mjs similar 123 --base public/atlas --limit 8
node cli/pixel-atlas.mjs get 123 --base public/atlas --out "exports/sprite.png"
```

- 默认文本检索组合索引可识别的英文词条与中文别名，跳过无法识别的片段。CLI 只检索一次，直接输出最终 JSON。要获得网页「精准」模式可自动应用的标签限制，请显式传入 `--subject`。
- `--style` 调整排名倾向。在当前索引版本的 `words.json` 中，`styles` 列出风格 ID，`aliases` 列出别名。`--subject` 把结果限定到一个英文数据集标签。两者也适用于 `similar`，在 `search` 和 `sheet` 中可单独使用。
- `similar` 基于参考位置的图像向量排序，会排除参考图。图集范围内的空位置返回 `[]`。
- `get` 返回元数据，设置 `--out file.png` 可保存有透明通道的 16×16 PNG。`sheet` 必须指定 `--out file.png`，并在旁边输出 JSON 清单，按排名列出位置、编号、主题、描述和像素坐标。导出会创建所需目录，并覆盖目标路径上的同名文件。使用导出素材前，请查看[许可和数据集署名](../README.zh-CN.md#许可)。

成功时向标准输出写入 JSON，可带 `--json`。失败时向标准错误输出信息并以非零状态退出。`--limit` 默认 12，接受 1–500，语义引擎最多返回 200 项。`--columns` 默认 8，接受 1–500。

## 可选的 V3 双语编码器

除 CLI 依赖外，在源码根目录再运行 `npm ci`（PowerShell 使用 `npm.cmd ci`）。将 [V3 INT8 网页包](../hf/model/ROUND3.md#usage)的五个文件放在同一目录。若已有本地评估导出，可参考[模型打包说明](../hf/README.md#model)。给 `search` 或 `sheet` 传入该目录、文本查询和语义图集路径，CLI 会在每次调用时从磁盘加载模型。

```powershell
node cli/pixel-atlas.mjs search "雨后发光的蓝色蘑菇" --base "D:\Pixel Atlas Data\atlas" --encoder "D:\Pixel Atlas Data\V3 web"
```

指定本地图集时，两种模式都从磁盘读取图集资源。显式指定的编码器失败时，命令会报错退出。去掉 `--encoder` 后重跑即可使用内置词表。

## 图集路径与兼容

`--base` 可以是相对于终端当前目录的路径、绝对路径、`file://` URL 或 HTTP(S) 图集根目录。Windows 示例为 `"D:\Pixel Atlas Data\atlas"` 或 `"file:///D:/Pixel%20Atlas%20Data/atlas/"`。

省略时默认使用 `https://cdn.pixelatlas.org/atlas/v1`。当语义索引清单不存在时，普通 `search` 和 `sheet` 会回退到旧图集的主题匹配，支持中文主题别名及颜色筛选。体验 V3 场景检索、风格、主题锁定、相似图或编码器时，请显式指定包含完整语义索引的图集。

运行 `npm test --prefix cli` 可执行 CLI 测试（PowerShell 使用 `npm.cmd test --prefix cli`）。

技能安装参见[通用说明](../skills/README.md)或 [DeepSeek Harness 说明](../dsh/README.md)。
