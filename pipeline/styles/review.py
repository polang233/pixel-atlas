"""Render a standalone contact sheet from the original atlas tiles."""

from base64 import b64encode
from collections import defaultdict
from html import escape
from io import BytesIO
import json

from PIL import Image


CSS = """
:root { color-scheme: dark; font: 16px/1.5 system-ui, sans-serif; background: #151818; color: #eef1e8; }
* { box-sizing: border-box; }
body { max-width: 1140px; padding: 36px clamp(16px, 4vw, 42px); margin: auto; }
h1, h2, h3, p { margin: 0; }
h1 { font-size: clamp(2rem, 6vw, 3.4rem); line-height: 1.05; letter-spacing: -.055em; }
p { color: #bac4bc; }
header p, .stats { margin-top: .65rem; }
nav { display: flex; flex-wrap: wrap; gap: 8px; margin: 1.5rem 0 2rem; }
a { color: #c3e8bc; }
nav a { border: 1px solid #425148; border-radius: 4px; padding: 4px 8px; text-decoration: none; }
nav a:hover, nav a:focus-visible { background: #2b3a30; text-decoration: underline; }
section { border-top: 1px solid #425148; padding: 1.25rem 0 2.5rem; }
section header { margin-bottom: 1rem; }
h2 { font-size: 1.9rem; letter-spacing: -.04em; }
h3 { margin: 1rem 0 .4rem; font-size: .92rem; }
.band { display: grid; grid-template-columns: repeat(auto-fit, minmax(104px, 1fr)); gap: 8px; }
figure { margin: 0; padding: 6px; border: 1px solid #425148; border-radius: 5px; background: #1e2420; }
figure[data-selected="false"] { background: #27231e; border-color: #54483a; }
.sprite { display: grid; place-items: center; min-height: 78px; border-radius: 2px; background: #363d38; }
img { display: block; image-rendering: pixelated; }
figcaption { margin-top: 5px; overflow-wrap: anywhere; font-size: .76rem; }
.score { display: block; font: .72rem/1.4 ui-monospace, monospace; color: #c8d5ca; }
"""


def sprite_data(atlas, shape, count, cells, subjects, sprite_ids):
    meta = json.loads((atlas / "meta.json").read_text(encoding="utf-8"))
    side = meta["side"]
    if shape != (side, side) or meta["count"] != count:
        raise ValueError("Review atlas and index layout must match")
    tile_cells, pixels = meta["l2"]["cells"], meta["l2"]["px"]
    tiles = defaultdict(list)
    for sprite_id in sprite_ids:
        y, x = divmod(int(cells[sprite_id]), side)
        tx, x = divmod(x, tile_cells)
        ty, y = divmod(y, tile_cells)
        tiles[tx, ty].append((sprite_id, x, y))

    sources = {}
    for (tx, ty), sprites in sorted(tiles.items()):
        name = f"{tx}_{ty}"
        captions = json.loads((atlas / "cap" / f"{name}.json").read_text(encoding="utf-8"))
        with Image.open(atlas / "l2" / f"{name}.webp") as tile:
            if tile.size != (tile_cells * pixels, tile_cells * pixels):
                raise ValueError(f"Invalid level-2 tile dimensions: {name}")
            for sprite_id, x, y in sprites:
                caption = captions[y * tile_cells + x]
                if caption is None or caption[:2] != [int(sprite_id), int(subjects[sprite_id])]:
                    raise ValueError(f"Atlas caption does not match the index at original ID {sprite_id}")
                sprite = tile.crop((x * pixels, y * pixels, (x + 1) * pixels, (y + 1) * pixels))
                encoded = BytesIO()
                sprite.save(encoded, format="PNG")
                sources[sprite_id] = b64encode(encoded.getvalue()).decode("ascii")
    return sources


def make_report(atlas, shape, metadata, scores, subjects, names, cells, samples):
    sprite_ids = {
        int(sprite_id)
        for bands in samples.values()
        for _, ids in bands.values()
        for sprite_id in ids
    }
    sources = sprite_data(atlas, shape, metadata["count"], cells, subjects, sprite_ids)
    count = metadata["count"]
    histogram = metadata["labelCardinality"]
    coverage = count - histogram[0]
    navigation = "".join(
        f'<a href="#style-{bit}">{escape(style)}</a>' for bit, style in enumerate(metadata["styles"])
    )
    parts = [f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pixel Atlas style candidate review</title>
<style>{CSS}</style>
</head>
<body>
<header>
  <h1>Style candidate review</h1>
  <p>Search generation <code>{escape(metadata["generation"])}</code> · {count:,} sprites · {len(samples)} themes</p>
  <p>Ranked independently by cosine similarity to each theme prompt. The first
  {count // 100:,} sprites per theme are candidates. Equal scores are ordered by original dataset ID.</p>
  <p class="stats">{coverage:,} with candidates ({coverage / count:.1%}) ·
  {histogram[0]:,} with none · {sum(histogram[2:]):,} with multiple candidates</p>
</header>
<nav aria-label="Themes">{navigation}</nav>
<main>"""]
    for bit, (style, bands) in enumerate(samples.items()):
        stats = metadata["perStyle"][style]
        common = " · ".join(
            f'{escape(entry["subject"])} ({entry["count"]:,})' for entry in stats["topSubjects"]
        )
        parts.append(f"""<section id="style-{bit}">
<header>
  <h2>{escape(style)}</h2>
  <p>Cutoff {stats["cutoffScore"]:.8f} · highest excluded {stats["highestExcludedScore"]:.8f}
  · {stats["cutoffTieCount"]:,} at cutoff score</p>
  <p>Most frequent candidate subjects · {common}</p>
</header>""")
        for title, (start, ids) in bands.items():
            parts.append(f'<h3>{escape(title)}</h3><div class="band">')
            for rank, sprite_id in enumerate(ids, start=start + 1):
                subject = escape(names[subjects[sprite_id]])
                selected = str(rank <= stats["candidateCount"]).lower()
                parts.append(f"""<figure data-selected="{selected}">
  <div class="sprite"><img src="data:image/png;base64,{sources[sprite_id]}" alt="{subject}" width="64" height="64"></div>
  <figcaption>{subject}
  <span class="score">Rank {rank:,}</span>
  <span class="score">{scores[bit, sprite_id]:.8f}</span>
  <span class="score">ID {sprite_id:,}</span></figcaption>
</figure>""")
            parts.append("</div>")
        parts.append("</section>")
    parts.append("</main>\n</body>\n</html>\n")
    return "\n".join(parts)
