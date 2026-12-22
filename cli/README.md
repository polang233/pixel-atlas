# Pixel Atlas CLI

[简体中文](README.zh-CN.md)

## Set up from a clean checkout

1. Get a full checkout of [Pixel Atlas](https://github.com/polang233/pixel-atlas) that includes this CLI. Open a terminal at its root. Use Node.js 24 or newer.
2. Install the CLI dependencies with `npm ci --prefix cli` (`npm.cmd ci --prefix cli` in Windows PowerShell). Check the entry point with `node cli/pixel-atlas.mjs --help`.
3. For V3 search, obtain a prepared atlas from the release provider or follow the [atlas and index preparation guide](../hf/README.md#local-builds) to make one from the source data. Use one matching set of atlas files and index generations. The examples below assume the atlas is at `public/atlas`. A checkout alone does not include those files.

The atlas root contains `meta.json` and `semantic/search/manifest.json`. Keep the generation directory named by the manifest under `semantic/search/`. Metadata and PNG export also use `subjects.json` and `cap/`. PNG export needs the full-resolution tiles in `l2/`.

## Search and export

The same commands work in PowerShell and POSIX shells. Quote queries and paths containing spaces.

```sh
node cli/pixel-atlas.mjs search "glowing blue mushroom" --base public/atlas --limit 12
node cli/pixel-atlas.mjs search "地牢宝箱" --style dungeon --base public/atlas
node cli/pixel-atlas.mjs search "深海生物" --style ocean --base public/atlas
node cli/pixel-atlas.mjs search --subject "slime" --base public/atlas
node cli/pixel-atlas.mjs sheet "地牢宝箱" --style dungeon --base public/atlas --columns 4 --out "exports/dungeon chests.png"
```

Use a `cell` from your search results for the next commands. Here, `123` is a placeholder. Keep the same atlas base throughout because cell numbers refer to positions in that atlas. The `id` field from `get` and sheet manifests identifies the original dataset record.

```sh
node cli/pixel-atlas.mjs similar 123 --base public/atlas --limit 8
node cli/pixel-atlas.mjs get 123 --base public/atlas --out "exports/sprite.png"
```

- The default text search combines recognized English terms and Chinese aliases from the active index and skips unknown fragments. The CLI runs one retrieval pass and writes the final JSON. For the label restriction that the web page can apply automatically in Precise mode, pass `--subject`.
- `--style` is a soft ranking preference. For a list of style IDs and vocabulary aliases, see the `styles` and `aliases` fields of the active generation's `words.json`. `--subject` limits results to one English dataset label. These options also work with `similar` and can replace the query in `search` and `sheet`.
- `similar` uses the reference cell's image vector and excludes the reference. Empty cells within the atlas return `[]`.
- `get` returns metadata. Add `--out file.png` for a 16×16 PNG with alpha. `sheet` requires `--out file.png` and writes an adjacent JSON manifest with cells, IDs, subjects, captions, and pixel coordinates in ranked order. Export creates parent folders as needed and overwrites files at the output paths. Review the [licensing and dataset attribution](../README.md#licences) before using exports.

Successful commands write JSON to stdout, with or without `--json`. Errors go to stderr with a nonzero exit status. The default limit is 12 and the accepted range is 1–500. The semantic engine returns at most 200 results. Sheet columns default to 8 and accept 1–500.

## Use the optional V3 encoder

Run `npm ci` at the checkout root (`npm.cmd ci` in PowerShell) in addition to the CLI install. Put the five files of the [V3 INT8 web bundle](../hf/model/ROUND3.md#usage) in one directory. See [model preparation](../hf/README.md#model) if you have a local evaluated export to package. Pass the directory to `search` or `sheet` alongside a text query and a semantic atlas base. The CLI reads the bundle from disk on each invocation.

```powershell
node cli/pixel-atlas.mjs search "雨后发光的蓝色蘑菇" --base "D:\Pixel Atlas Data\atlas" --encoder "D:\Pixel Atlas Data\V3 web"
```

With a local atlas base, both modes read atlas assets from disk. If the requested encoder fails, the command exits with an error. Rerun without `--encoder` to use the built-in vocabulary.

## Atlas base and compatibility

`--base` accepts a directory relative to the current working directory, an absolute path, a `file://` URL, or an HTTP(S) atlas root. For example, a Windows path can be written as `"D:\Pixel Atlas Data\atlas"` or `"file:///D:/Pixel%20Atlas%20Data/atlas/"`.

If omitted, the base is `https://cdn.pixelatlas.org/atlas/v1`. When the semantic manifest is absent, plain `search` and `sheet` fall back to subject matching against the legacy atlas. It supports Chinese subject aliases and color filters. Use an explicit base with the complete semantic index for V3 scene search, style, subject locks, similarity, or the encoder.

Run the fixture tests with `npm test --prefix cli` (`npm.cmd test --prefix cli` in PowerShell).

For agent installation, see the [generic skill guide](../skills/README.md) or the [DeepSeek Harness guide](../dsh/README.md).
