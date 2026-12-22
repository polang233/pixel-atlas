"""Build offline semantic map resources in two stages: base, then tiles."""

import argparse
import gzip
from hashlib import sha256
import json
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image
from scipy import ndimage
from threadpoolctl import threadpool_limits

from geography import make_world
from semantics import CLUSTERS, load_array
from terrain import paint
from world import REGIONS

TILE_CELLS = 32
SAMPLE_SIDE = 64
SPRITE_SIZE = 16


def old_grid(layout, count):
    with np.load(layout, allow_pickle=False) as saved:
        grid = saved["grid"].ravel()
    ids = grid[grid >= 0]
    if count > np.iinfo(np.int32).max or len(grid) > np.iinfo(np.int32).max:
        raise ValueError("Grid cannot be addressed by signed 32-bit indices")
    if (grid < -1).any() or len(ids) != count or not np.array_equal(np.sort(ids), np.arange(count)):
        raise ValueError("Old color grid must contain every original ID exactly once")
    return grid


def sprite_block(ids, tokens, colors):
    """Make an RGBA sprite sheet from original IDs in cell order."""
    h, w = ids.shape
    occupied = ids >= 0
    block = np.zeros((h, w, SPRITE_SIZE, SPRITE_SIZE, 4), np.uint8)
    originals = ids[occupied]
    order = np.argsort(originals, kind="stable")
    pixels = np.empty((len(order), SPRITE_SIZE ** 2), dtype=tokens.dtype)
    pixels[order] = tokens[originals[order]]
    pixels = pixels.reshape((-1, SPRITE_SIZE, SPRITE_SIZE))
    rgba = np.empty((*pixels.shape, 4), dtype=np.uint8)
    rgba[..., :3] = colors[pixels]
    rgba[..., 3] = (pixels != 0) * 255
    block[occupied] = rgba
    return block.transpose(0, 2, 1, 3, 4).reshape(h * SPRITE_SIZE, w * SPRITE_SIZE, 4)


def local_coordinates(features, labels, centers):
    """Place microclusters by their regional PCA and preserve local variation."""
    unique, inverse, counts = np.unique(labels, return_inverse=True, return_counts=True)
    regional = centers[unique]
    middle = np.average(regional, axis=0, weights=counts)
    centered = regional - middle
    _, axes = np.linalg.eigh((centered.T * counts) @ centered)
    axes = axes[:, -2:].copy()
    signs = axes[np.argmax(np.abs(axes), axis=0), np.arange(2)]
    axes *= np.sign(signs)
    projected_centers = centered @ axes
    delta = features @ axes - (regional @ axes)[inverse]
    neighbors = np.linalg.norm(projected_centers[:, None] - projected_centers[None, :], axis=2)
    np.fill_diagonal(neighbors, np.inf)
    extent = np.clip(neighbors.min(axis=1) * 0.46, 0.045, 0.21)
    for i, radius in enumerate(extent):
        mask = inverse == i
        residual = delta[mask]
        spread = np.maximum(np.quantile(np.abs(residual), 0.85, axis=0), 1e-5)
        delta[mask] = radius * np.tanh(residual / spread)
    points = projected_centers[inverse] + delta
    if not np.isfinite(points).all():
        raise ValueError("Invalid regional projection")
    return points


def pack(points, cells, width):
    """Recursively match equal populations along the longer geographic axis."""
    positions = np.column_stack((cells % width, cells // width))
    assignment = np.empty(len(cells), dtype=np.int32)

    def split(items, slots):
        coords = positions[slots]
        axis = np.ptp(coords, axis=0).argmax()
        if len(items) <= 16:
            source = items[np.argsort(points[items, axis], kind="stable")]
            target = slots[np.argsort(coords[:, axis], kind="stable")]
            assignment[target] = source
            return
        half = len(items) // 2
        source = items[np.argpartition(points[items, axis], half)]
        target = slots[np.argpartition(coords[:, axis], half)]
        split(source[:half], target[:half])
        split(source[half:], target[half:])

    indices = np.arange(len(cells), dtype=np.int32)
    split(indices, indices)
    return assignment


def place_sprites(regions, counts, labels, centers, features, region_of_id, old_cells):
    grid = np.full(regions.size, -1, dtype="<i4")
    original = grid.copy()
    for rid, region in enumerate(REGIONS):
        ids = np.flatnonzero(region_of_id == rid)
        cells = np.flatnonzero(regions.ravel() == rid)
        if len(cells) != counts[rid]:
            raise ValueError(f"Land quota mismatch in {region.en}")
        points = local_coordinates(features[ids].astype(np.float32), labels[ids], centers)
        ordered = ids[pack(points, cells, regions.shape[1])]
        grid[cells] = old_cells[ordered]
        original[cells] = ordered
    return grid.reshape(regions.shape), original.reshape(regions.shape)


def sample_positions(original, regions, labels, relevance, tokens):
    """Choose representative sprites from spatial bins, then rank for coverage."""
    w = regions.shape[1]
    size = SAMPLE_SIDE ** 2
    cells = np.flatnonzero(original.ravel() >= 0)
    ids = original.ravel()[cells]
    merit = np.empty(len(ids), dtype=np.float32)
    for cid in range(CLUSTERS):
        member = labels[ids] == cid
        values = relevance[ids[member]]
        lo, hi = np.quantile(values, [0.40, 0.97])
        merit[member] = np.clip((values - lo) / max(hi - lo, 1e-6), 0, 1)
    x, y = cells % w, cells // w
    block = x // 8 + ((w + 7) // 8) * (y // 8)
    order = np.lexsort((-merit, block))
    # Compare up to four relevant sprites in each bin for legibility.
    first = np.r_[0, 1 + np.flatnonzero(np.diff(block[order]))]
    rank = np.arange(len(order)) - np.repeat(first, np.diff(np.r_[first, len(order)]))
    candidates = order[rank < 4]
    visible = np.empty(len(candidates), dtype=np.float32)
    by_original = np.argsort(ids[candidates], kind="stable")
    for start in range(0, len(candidates), 8192):
        chunk = by_original[start:start + 8192]
        visible[chunk] = (tokens[ids[candidates[chunk]]] != 0).mean(axis=1)
    quality = 0.72 * merit[candidates] + 0.28 * np.clip(1 - np.abs(visible - 0.50) / 0.50, 0, 1)
    ranking = np.lexsort((-quality, block[candidates]))
    best = ranking[np.r_[True, np.diff(block[candidates[ranking]]) != 0]]
    positions = cells[candidates[best]]
    if len(positions) < size:
        raise ValueError("Too few spatial bins for the sample sheet")
    strength = quality[best]
    x, y = positions % w, positions // w
    region = regions.ravel()[positions]
    cluster = labels[original.ravel()[positions]]
    regional_counts = np.bincount(regions.ravel()[cells], minlength=len(REGIONS))
    # Give each region four landmarks, with four additional slots for large regions.
    target = np.full(len(REGIONS), 100 // len(REGIONS))
    target[np.argsort(-regional_counts, kind="stable")[:100 % len(REGIONS)]] += 1
    used = np.zeros_like(target)
    seen = np.zeros(CLUSTERS, dtype=np.int32)
    nearest = (x - w // 2) ** 2 + (y - regions.shape[0] // 2) ** 2
    weights = 0.68 + strength * 0.44
    depth = ndimage.distance_transform_edt(original >= 0).ravel()[positions]
    landmark_weights = (0.63 + 0.37 * np.clip(depth / 38, 0, 1)) * weights
    chosen = []
    for i in range(size):
        score = nearest * weights
        if i < 100:
            eligible = (used[region] < target[region]) & (used[region] == used.min())
            score = np.where(eligible, nearest * landmark_weights / (1 + 0.18 * seen[cluster]), -1)
        pick = score.argmax()
        chosen.append(positions[pick])
        used[region[pick]] += 1
        seen[cluster[pick]] += 1
        distance = (x - x[pick]) ** 2 + (y - y[pick]) ** 2
        nearest = distance if i == 0 else np.minimum(nearest, distance)
    return np.asarray(chosen)


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


def build_base(data, layout, scratch, out):
    tokens = load_array(data, "tokens")
    colors = load_array(data, "palette")
    count = len(tokens)
    with np.load(scratch / "clusters.npz", allow_pickle=False) as catalog:
        labels = catalog["labels"]
        centers = catalog["centers"]
        relevance = catalog["relevance"]
    features = load_array(scratch, "features")
    if len(labels) != count or len(features) != count:
        raise ValueError("Cluster cache and sprite data do not match")
    cluster_list = [cluster for region in REGIONS for cluster in region.clusters]
    if sorted(cluster_list) != list(range(CLUSTERS)):
        raise ValueError("Region catalog must assign each cluster exactly once")
    cluster_regions = np.empty(CLUSTERS, dtype=np.uint8)
    for rid, region in enumerate(REGIONS):
        cluster_regions[list(region.clusters)] = rid
    region_of_id = cluster_regions[labels]
    counts = np.bincount(region_of_id, minlength=len(REGIONS))
    old = old_grid(layout, count)
    old_cells = np.empty(count, dtype=np.int32)
    old_cells[old[old >= 0]] = np.flatnonzero(old >= 0)
    regions, anchors = make_world(counts)
    print("Coastlines and region quotas resolved", flush=True)
    with threadpool_limits(limits=4), np.errstate(invalid="ignore", divide="ignore", over="ignore"):
        grid, original = place_sprites(regions, counts, labels, centers, features, region_of_id, old_cells)
    print(f"Packed {count:,} sprites", flush=True)
    overview = paint(regions, anchors)
    chosen = sample_positions(original, regions, labels, relevance, tokens)
    samples = np.column_stack((chosen, grid.ravel()[chosen], regions.ravel()[chosen]))
    sheet = sprite_block(original.ravel()[chosen].reshape(SAMPLE_SIDE, SAMPLE_SIDE), tokens, colors)
    h, w = regions.shape
    meta = {
        "width": w, "height": h, "count": count,
        "layoutSha256": sha256(old.astype("<i4").tobytes()).hexdigest(),
        "regions": [
            dict(id=i, en=region.en, zh=region.zh, x=x, y=y, count=int(counts[i]), query=region.query)
            for i, (region, (x, y)) in enumerate(zip(REGIONS, anchors))
        ],
    }
    out.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="base-", dir=scratch) as temporary:
        stage = Path(temporary)
        grid.tofile(stage / "grid.bin")
        regions.tofile(stage / "regions.bin")
        for name in ("grid.bin", "regions.bin"):
            (stage / (name + ".gzip")).write_bytes(gzip.compress((stage / name).read_bytes(), compresslevel=4, mtime=0))
        overview.save(stage / "overview.png")
        Image.fromarray(sheet).save(stage / "samples.webp", lossless=True, method=4, exact=True)
        write_json(stage / "samples.json", samples.tolist())
        write_json(stage / "meta.json", meta)
        for filename in ("grid.bin", "regions.bin", "grid.bin.gzip", "regions.bin.gzip", "overview.png", "samples.webp", "samples.json", "meta.json"):
            os.replace(stage / filename, out / filename)
    print(f"Base resources ready at {out} ({w} x {h})", flush=True)


def tile_jobs(grid):
    h, w = grid.shape
    for y in range(0, h, TILE_CELLS):
        for x in range(0, w, TILE_CELLS):
            cells = grid[y:y + TILE_CELLS, x:x + TILE_CELLS]
            if (cells >= 0).any():
                yield f"{x // TILE_CELLS}_{y // TILE_CELLS}.webp", cells


def build_tiles(data, layout, scratch, out, workers):
    meta = json.loads((out / "meta.json").read_text(encoding="utf-8"))
    grid = np.memmap(out / "grid.bin", mode="r", dtype="<i4", shape=(meta["height"], meta["width"]))
    old = old_grid(layout, meta["count"])
    if sha256(old.astype("<i4").tobytes()).hexdigest() != meta["layoutSha256"]:
        raise ValueError("Color grid changed since the map base was built")
    tokens, colors = load_array(data, "tokens"), load_array(data, "palette")
    dest = out / "tiles"
    dest.mkdir(parents=True, exist_ok=True)
    staging = scratch / "tile-staging"
    staging.mkdir(parents=True, exist_ok=True)
    jobs = list(tile_jobs(grid))
    expected = {filename for filename, _ in jobs}

    def render(job):
        filename, cells = job
        ids = np.full((TILE_CELLS, TILE_CELLS), -1, dtype=np.int32)
        h, w = cells.shape
        ids[:h, :w] = np.where(cells >= 0, old[cells], -1)
        pixels = sprite_block(ids, tokens, colors)
        stage = staging / filename
        Image.fromarray(pixels).save(stage, lossless=True, method=2, exact=True)
        os.replace(stage, dest / filename)

    # At intermediate zoom show one native sprite per 8x8 neighborhood.
    # Separating these sheets keeps the overview fast on mobile.
    districts = out / "districts"
    districts.mkdir(exist_ok=True)
    step = 8
    side = 64
    span = side * step
    for y in range(0, grid.shape[0], span):
        for x in range(0, grid.shape[1], span):
            cells = grid[y+4:y+span:step, x+4:x+span:step]
            ids = np.full((side, side), -1, dtype=np.int32)
            ids[:cells.shape[0], :cells.shape[1]] = np.where(cells >= 0, old[cells], -1)
            name = f"{x//span}_{y//span}.webp"
            Image.fromarray(sprite_block(ids, tokens, colors)).save(
                staging / name, lossless=True, method=2, exact=True)
            os.replace(staging / name, districts / name)

    with ThreadPoolExecutor(max_workers=workers) as executor:
        for i, _ in enumerate(executor.map(render, jobs), 1):
            if i % 200 == 0 or i == len(jobs):
                print(f"Encoded {i:,}/{len(jobs):,} tiles", flush=True)
    for existing in dest.glob("*.webp"):
        if existing.name not in expected:
            existing.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=["base", "tiles"])
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--layout", type=Path, required=True)
    parser.add_argument("--scratch", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--workers", type=int, default=5)
    args = parser.parse_args()
    if args.stage == "base":
        build_base(args.data, args.layout, args.scratch, args.out)
    else:
        build_tiles(args.data, args.layout, args.scratch, args.out, args.workers)


if __name__ == "__main__":
    main()
