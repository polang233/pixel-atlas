---
name: pixel-atlas
description: Find Pixel Atlas sprites by description or visual similarity, narrow results by style or subject, and export pixel sprites or sprite sheets.
---

# Pixel Atlas

Use a full Pixel Atlas checkout and Node.js 24 or newer. From the checkout root, install the CLI with `npm ci --prefix cli` (`npm.cmd ci --prefix cli` in PowerShell). See `cli/README.md` or `cli/README.zh-CN.md` in the checkout for setup and asset preparation.

## Run the CLI

Use the checkout root as the working directory or pass an absolute path to `cli/pixel-atlas.mjs`. Run commands with Node, quoting paths and queries that contain spaces. Resolve relative output destinations against the user's working directory before changing directories.

The CLI defaults to the public v2 atlas with a semantic index. For a local atlas or mirror, pass `--base public/atlas` or the requested directory or HTTP(S) root to every command. Style, subject locks, similarity and the optional encoder need `semantic/search/manifest.json` and its generation files. If the selected atlas lacks the manifest, plain text search and sheets fall back to legacy subject matching.

```sh
node cli/pixel-atlas.mjs search "glowing blue mushroom" --limit 12
node cli/pixel-atlas.mjs search "地牢宝箱" --style dungeon
node cli/pixel-atlas.mjs search --subject "slime"
node cli/pixel-atlas.mjs sheet "地牢宝箱" --style dungeon --columns 4 --out "exports/dungeon chests.png"
```

- Use the default bilingual vocabulary first. Unknown fragments can be skipped. If results miss the requested subject, try a short English label or its Chinese alias. The active generation's `words.json` lists available style IDs and aliases. Use `--style` to bias the ranking and `--subject` to restrict matches to an English atlas label.
- For visual similarity, run `node cli/pixel-atlas.mjs similar 123 --limit 8`. Replace `123` with a returned `cell` and keep the same atlas base. The `id` field identifies the original dataset record.
- For metadata, run `node cli/pixel-atlas.mjs get 123` with the actual cell. Add `--out "exports/sprite.png"` to save a 16×16 PNG. A sheet produces a PNG and an adjacent JSON manifest. Export requires `cap/`, `subjects.json`, and `l2/` in the atlas. Use the user's requested destination and keep the manifest with its sheet. Existing output files are overwritten.
- If the user provides the local five-file V3 INT8 bundle and wants encoder search, install the checkout root dependencies with `npm ci` (`npm.cmd ci` in PowerShell). Supply `--encoder` followed by the quoted bundle directory on `search` or `sheet`, with a text query.
- Parse stdout as JSON after a successful exit. On failure, report the CLI error from stderr. Review the checkout's licensing and dataset attribution before using exported assets.

中文使用说明见源码目录下的 `cli/README.zh-CN.md`。
