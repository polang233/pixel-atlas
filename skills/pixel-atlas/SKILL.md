---
name: pixel-atlas
description: Search Pixel Atlas for existing 16×16 game sprites in Chinese or English (像素星图、像素素材、精灵表). Find visual variants, compare styles or assemble a PNG sprite sheet with coordinates.
---

# Pixel Atlas

Use the route the user requested. For asset retrieval, prefer the configured Pixel Atlas MCP tools, then a local checkout with Node.js 24+. When only a browser is available, offer a clickable search.

## Find and choose sprites

- Search a short, concrete subject in the user's language. Try a shorter term or a translation if needed. Explain weak matches. A score ranks candidates and is not a probability.
- Keep the same atlas throughout. Use the returned `cell` for lookup and similarity. Keep the original dataset `id` for attribution. A cell can be zero.
- Check the PNG or sheet visually when possible. When the user requests a consistent set, choose matching outlines, palette and perspective. Distinguish variants from actual animation frames.

## MCP

1. Call `pixel_atlas_search` with `{"query":"地牢宝箱","limit":8}`. Optional `subject` locks an English atlas label and `style` biases ranking.
2. Pass a returned cell to `pixel_atlas_get` for the original PNG and metadata or `pixel_atlas_similar` for visual variants.
3. Pass the chosen cells, in order, to `pixel_atlas_sheet` with `columns`. It returns PNG content and a coordinate manifest for up to 24 cells. These tools do not save files. Only claim a file was saved after verifying it.

## CLI

Use the checkout root and its CLI dependencies (`npm ci --prefix cli`). If the user has a local atlas, pass the same `--base` directory on every command. The default reads the public v2 atlas. Parse JSON from stdout and check the exit status.

```sh
node cli/pixel-atlas.mjs search "地牢宝箱" --style dungeon --limit 8
node cli/pixel-atlas.mjs similar 1001107 --limit 8
node cli/pixel-atlas.mjs get 1001107 --out tomato.png
node cli/pixel-atlas.mjs sheet "slime" --subject slime --limit 8 --columns 4 --out slime.png
```

The example cell is from the public v2 atlas. Substitute actual results. Resolve output paths against the user's working directory. Use new names for both the PNG and adjacent sheet JSON unless replacement was requested. CLI sheets use ranked results. Use MCP for a handpicked order. Only use `--encoder` on search or sheet with a user-provided local V3 bundle and the checkout's root dependencies.

## Share

Use returned public result URLs when helpful. For a public search link, URL-encode the term in `https://pixelatlas.org/explore/?utm_source=agent-skill&q=...` or use `/en/explore/` for English. Add `&kit=1` for the [abandoned mine kit](https://pixelatlas.org/explore/?utm_source=agent-skill&q=废弃矿洞&kit=1). Keep private queries and local mirror cells out of public links. A link alone does not verify a match.

Identify Pixel Atlas and the [Angais source](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m#rights-and-provenance) when handing off assets. Sprites are AI-generated. Flag recognizable third-party designs and refer to the [licences](https://github.com/polang233/pixel-atlas#licences).
