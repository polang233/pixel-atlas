# Local Chinese caption overlay

Run from the repository root in Windows PowerShell with 64-bit Python 3.10+
(standard library), Node 24+ and the project's existing dependencies. Use a
private, stable local input file. Keep the input outside any served directory.

```powershell
py -3 -B -m unittest discover -s pipeline/captions -p "test_*.py"
py -3 -B pipeline/captions/build_zh.py "$HOME\captions.jsonl"
py -3 -B pipeline/captions/build_zh.py "$HOME\captions.jsonl" --verify
node --input-type=module -e "import { useChineseCaptions } from './src/atlas.ts'; if (useChineseCaptions()) process.exit(1)"
npm run test:cli
npm run typecheck
$env:VITE_CAP_ZH_BASE = '/.local/cap-zh'
npm run dev -- --host 127.0.0.1
```

Use a dedicated shell for this local Vite session. The default output
`.local/cap-zh` stays outside the public build. The reader is off unless
`VITE_CAP_ZH_BASE` is set. For a local production preview, mount only the
generated tiles and manifest at that URL on the loopback server. Keep
overlays out of release trees, Space assets, uploads and version control.
The reader is disabled in Space. No publishing steps are included.

## Data contract

Supply UTF-8 JSONL without a BOM, one object per line, up to 1 MiB per
line, with exactly these fields (synthetic example).

```json
{"id":0,"en":"blue square","zh":"蓝色方块","status":"candidate"}
```

IDs must be consecutive integers from zero through count minus one. Each
original ID must occur exactly once across `public/atlas/cap/*.json`.
English must match the original string exactly, even for withheld entries.
Status must be `candidate`, `reviewed` or `withheld`. Withheld takes precedence
over blank Chinese. Other Chinese strings are trimmed. No language inference
or review promotion is performed. Use `--cap PATH --count 4 --cells 2` for a
small fixture with four IDs and 2×2 tiles. Defaults are 1,409,404 IDs and
32×32 tiles.

The builder indexes line offsets in a read-only memory map, then reads the
source by ID in tile order. The offset array and coverage bitmap use about
9 bytes per ID plus tile buffers and OS-managed mapped pages. A second pass
recomputes and compares every output byte and checks the entire file set
before renaming the staged directory. Existing output is refused. Choose a
fresh path for a new generation. Verification is read-only.

Each `tx_ty.json` mirrors the source slots in row-major order. An entry is
`null` or `[id,en,zh,status]`. The small `manifest.json` contains `version`
(1), `count`, `cells` (tile width), `shards`, `included` and `stats`. The four
disjoint counters are candidate, reviewed, withheld and empty. Included is
candidate plus reviewed. No paths, source metadata or withheld text are exported.

## UI handoff

- Import `cellInfo` and `displayCaption` from the atlas module. For detail
  and hover in Explore and Hero, assign `element.textContent = displayCaption(info)`
  after checking the current selection or hover token. Use `info.caption` for
  original English. Expose `info.captionZhStatus` when labeling review state.
  Rerun the lookup on locale change for an open selection and invalidate stale
  hover callbacks. Use `cellInfo(cell, false)` for English-only consumers.
- Explore sheet ZIP entries keep `caption` and optionally include `captionZh`
  and `captionZhStatus`. Hero's separate exporter must copy both fields too.
- Check that startup, English browsing and Space make no overlay requests.
  On Chinese lookup expect a shared manifest and one matching tile, cached
  across nearby hits. Each optional request times out after 600 ms. A missing
  manifest backs off for 30 s. Test missing files, stale ID or English,
  withheld slots and switching to English mid-request. All should show
  original English. Reload after changing the local overlay.
