# 像素星图 for Aseprite

[English](README.md) · [Aseprite 官方社区讨论](https://community.aseprite.org/t/pixel-atlas-for-aseprite-free-offline-sprite-search-in-english-and-chinese/29399) · [切换三个候选看实拍](https://pixelatlas.org/?utm_source=github&lesson=swap#aseprite) · [Aseprite 官方安装说明](https://aseprite.org/docs/extensions/)

画地牢时搜“宝箱”，套用当前画布的调色板，双击放进新图层。基础包与可选的完整图库都能离线使用。无需注册账号、下载模型、安装 Node.js 或配置密钥。

![7 倍大图与画布局部实拍](../public/aseprite-shots/zh-target.png)

## 安装

也可以在 [itch.io](https://polang233.itch.io/pixel-atlas-for-aseprite) 免费下载。先装 **Starter extension**，需要完整图库时再加装 **Full library**。

1. 下载 [Pixel-Atlas.aseprite-extension](https://github.com/polang233/pixel-atlas/releases/download/aseprite-v1.0.0/Pixel-Atlas.aseprite-extension)，约 11.8 MiB，安装后约 22 MiB。精选库有 53,648 张素材，覆盖全部 6,194 个主题。建议使用近期的 Aseprite 1.3 版本，已在 macOS Apple Silicon 上用 1.3.18.7 源码构建版实测。
2. 双击文件并确认安装。系统没有关联文件时，在 Aseprite 的 **编辑 → 首选项 → 扩展 → 添加扩展** 中选择文件，无需解压。
3. 在 **文件 → Pixel Atlas…** 打开。首次使用按提示允许读取随包的 `atlas.dat`，可以记住这项选择，无需勾选完全信任。界面为英文时，点右上角的「中文」。

面板可以在画画时保持打开。再次点菜单可关闭。需要全部 1,409,404 张素材时，双击安装 [Pixel-Atlas-Library.aseprite-extension](https://github.com/polang233/pixel-atlas/releases/download/aseprite-v1.0.0/Pixel-Atlas-Library.aseprite-extension)，下载约 230 MiB，安装后另占约 492 MiB。重新打开面板，在「关于」确认显示「完整图库」。图库附有 Atlas Night 调色板。

## 原位试换

1. 打开[宝箱示例](../public/aseprite-shots/vault.aseprite)，在时间轴选中 `treasure chest #28760` 图层，搜索“宝箱”并单击缩略图。右侧是素材的 **7 倍大图**，底部是当前帧的画布局部和图层名。金色角标框住待替换的 16×16 区域。
2. 点击画布局部或「原位试换」，也可以在素材网格按 **R**。用左右键、滚轮或底部缩略图切换，观察素材放进场景后的样子。
3. 按 **F** 或点「留作候选」，把当前效果放进下一个空位。也可以直接点指定空位。最多三个候选会与原图和当前试换效果并排显示。
4. 按 **1、2、3** 或点候选图，在画布上回看。右键移除候选，其他候选的编号不变。空格切换原图和试换效果。退出本次试换后候选自动清空。
5. 按回车保留眼前的画面。正在对比原图时，回车会保留原图。按 Esc 或关闭窗口取消试换。如果窗口会遮住目标，插件会临时平移画布，退出时恢复原视角。确认替换后一次撤销就能复原。

![在同一场景中比较三个候选和原图](../docs/screenshots/aseprite/zh-swap.gif)

当前帧图像不超过 16×16 时整张替换，保留图层透明度，裁去透明边的图像按原中心对齐。更大的图像请先在图像范围内框选完整的 16×16 方形，框外像素不变。切换图层、帧或选区时，画布局部会更新。请先显示并解锁图层与上层组。链接帧需先取消链接，避免影响其他帧。背景层、参考层和瓦片地图层不参与试换。

## 更新

打开「关于 → 查看更新」，在 [GitHub 发行页](https://github.com/polang233/pixel-atlas/releases)找到最新的 `aseprite-v` 版本，与已装版本比较。关闭面板，双击新版 `Pixel-Atlas.aseprite-extension` 确认覆盖。直接更新会保留收藏、语言和缩略图比例，先卸载可能清掉这些偏好。除非发行说明要求，完整图库不用重下。重开面板后在「关于」核对版本和素材数量。

更新由用户手动发起，插件不会在后台联网。左上角的星图标志打开主页。「关于」里可直达 GitHub、Hugging Face 合集和主站教程。

![版本、图库状态和项目入口](../public/aseprite-shots/zh-about.png)

## 从搜图到画布

官网「获取 → Aseprite 插件与教程」里可以点「试做精灵表」，跨四组挑选最多 24 张图，导出 PNG 后在插件里点「导入 PNG → 转分层图」。每张图独立一层，保留原网格中的空位。

只要一张时，在星图里复制素材分享链接，直接粘贴到插件搜索框。也可输入数据集编号，如 `#28760`。定位在本地完成。精选库没有收录时，可以加装完整图库，或从官网下载单张 PNG 后导入。

- 搜“史莱姆”“蓝色蘑菇”或 `dungeon chest`，也可点冒险、农场和矿洞套装。在浏览网格按 1、2、3 或单击 1×、2×、3×，每页分别显示 96、24、12 张，设置会自动保存。按 17 种自动画风标签筛选。
- 单击看 7 倍预览，点大图切换深浅背景，点色块取前景色。点「前景色」按当前颜色排序。点「套色板」预览当前画布配色，再点「原色」还原。切换画布或帧时也会自动恢复原色。
- 双击素材或点「+ 图层」，在当前帧新建图层，位置在选区或画布中央。可以一次撤销。没有画布时会新建 16×16 文档。
- 点「相似图」按轮廓和颜色查看同主题变体。右键或点「收藏」保留最多 256 张。打开收藏再点「转分层图」即可生成每张素材独立一层的精灵表。
- 点「分层图」按显示比例将当前整页排成 12、6 或 4 列。也可点「导入 PNG」，选择网站下载包解压出的精灵表或自己的 PNG。支持最多 1,024 格、无间距的 16×16 网格，空格不建图层且保留原位置。
- 网格获得焦点后，方向键移动，空格收藏，退格键或「返回」恢复上次的页码与选中项，回车插入，滚轮或 Page Up / Down 翻页。点「官网」在浏览器查看当前素材，当前作品和本地图片不会上传。

| 史莱姆的形状和配色 | 我的收藏 |
| --- | --- |
| ![搜图实拍](../public/aseprite-shots/zh-slime.png) | ![收藏实拍](../public/aseprite-shots/zh-saved.png) |

![1× 比例下的 96 张缩略图](../public/aseprite-shots/zh-dense.png)

![在 Aseprite 中生成的冒险精灵表](../docs/screenshots/aseprite/sheet.png)

本地检索使用双语主题、别名和词向量，未搭载官网可选的 V3 模型。画风标签为自动估计。索引色画布会匹配自身调色板，灰度画布将转成亮度，需要保留原色时请使用 RGB 画布。

## 来源

独立社区插件，与 Aseprite 官方无隶属关系。原图来自 [Angais 数据集](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m#rights-and-provenance)，由 Krea 2 生成。CC0 仅限上游可放弃的权利，商用前需核查 Krea 条款及第三方权利。扩展代码采用 MPL-2.0，像素星图新增的数据贡献采用 CC BY 4.0。[署名与许可](src/CREDITS.txt) · [源码构建与测试](README.md#build-from-source)
