# Search Pixel Atlas (双语搜图)

From the repository root, use Node.js 24 and install the [CLI](../cli/README.md) dependencies once. Python 3.9+ needs only its standard library and Node on PATH. Both examples accept English and Chinese.

（在仓库根目录使用 Node.js 24，先安装一次 [CLI 依赖](../cli/README.zh-CN.md)。Python 3.9+ 只用标准库，需能直接运行 node。两个示例都支持中英文。）

```sh
npm ci --prefix cli
node examples/search.mjs "blue chest" --limit 3
python3 examples/search.py "地牢宝箱" --out "exports/chest.png"
```

On Windows use `npm.cmd` and `python`. The default vocabulary search reads the public atlas online. For local data add `--base public/atlas`.

（Windows 下用 `npm.cmd` 和 `python`。默认联网查询公开图集的词表，已有本地图集可加 `--base public/atlas`。）

- `url` opens the query on the public site. Rankings may differ.（点击链接在公开网站搜同一个词，排序可能不同。）
- `hits` contains ranked matches, up to five by default. `first.cell` locates the sprite in this atlas for CLI `get`. `first.id` identifies the original dataset record.（默认最多返回五条。取图用当前图集的位置编号 `cell`，原始数据集编号为 `id`。）
- `--out` saves only the first PNG and refuses to overwrite files. No matches give `hits: []`, `first: null` and no file.（可选保存首张 PNG，同名文件会报错。无结果时不写文件。）

Run the offline smoke test after setup with `node --test examples/smoke.mjs`. It uses a temporary miniature atlas and both runtimes.

（安装依赖后运行 `node --test examples/smoke.mjs`，用临时小图集离线验证两种语言。）
