# Style candidate export

Run from the repository root with Python, NumPy and Pillow with WebP support. Use a built atlas and a local semantic search index. The exporter reads the generation in the search manifest once at startup and uses its existing quantized embeddings.

```sh
python3 -B pipeline/styles/export_labels.py \
  --index public/atlas/semantic/search \
  --layout pipeline/.cache/layout.npz \
  --atlas public/atlas \
  --output public/atlas/semantic/styles \
  --report .local/semantic/style-check.html \
  --scratch .local/semantic

python3 -B -m unittest discover -s pipeline/styles
```

The atlas path contains `meta.json`, full-resolution `l2/` sprite tiles, and aligned `cap/` records. Keep the scratch directory, export directory, and report on the same filesystem for atomic file replacement. Use distinct destinations for concurrent runs. The exporter replaces `metadata.json` last. Consumers can verify the manifest's `labelsSha256` against the binary when pairing files.

## Ranking and binary format

Each style uses the quantized prompt row referenced by `words.json`. The exporter evaluates every image shard and computes the int8 dot product, multiplied by the image row's stored inverse norm and divided by the prompt row's L2 norm. It ranks each theme independently and selects exactly `floor(count / 100)` sprites per theme, breaking score ties by ascending original ID. At the current corpus size this yields 14,094 candidates per theme. Theme membership can overlap.

- `labels.bin` has exactly `4 * count` bytes. Read a little-endian unsigned 32-bit mask at byte offset `4 * original_id`. The original ID is `grid.ravel()[cell]` from the layout. Mask bit `i` corresponds to `metadata.json`'s `styles[i]`, in prompt-vector row order. A zero mask means the sprite fell outside every candidate quota.
- `labels.bin.gzip` holds the same masks compressed for on-demand use in the browser.
- `metadata.json` records the schema version, search generation, ranking method, corpus count, theme order, per-theme score cutoffs and most common subjects, the label file checksum, and a histogram indexed by the number of candidates on each sprite.

## Review

Open the HTML directly in a browser. It embeds the original 16×16 sprite crops from the atlas. The page shows the highest scores, the last candidates inside the cutoff, and the first examples outside it, with original IDs, within-theme ranks, subject labels, and scores. Set `--samples-per-group` to change the default of eight examples, capped by the candidate quota.

This is a qualitative review of ranking behavior. The percentile fixes the size of each candidate set. Cosine scores reflect association with theme prompts and can favor familiar objects and repeated variants. Theme overlap and variation in relevance are expected, especially near the cutoff. Use independently annotated examples to measure precision or recall.
