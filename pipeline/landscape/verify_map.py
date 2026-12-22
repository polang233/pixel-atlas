"""Verify an offline semantic map against the color layout and source sprites."""

import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree


def require(condition, message):
    if not condition:
        raise ValueError(message)


def read_image(path, size, lossless=False):
    with Image.open(path) as image:
        require(image.size == size, f"Wrong image size for {path}")
        if lossless:
            require(image.format == "WEBP", f"Expected WebP in {path}")
        else:
            require(image.format == "PNG" and image.mode == "RGBA", "Overview must be RGBA PNG")
        pixels = np.array(image.convert("RGBA"))
    if lossless:
        with path.open("rb") as data:
            header = data.read(12)
            require(header[:4] == b"RIFF" and header[8:12] == b"WEBP", f"Invalid WebP header in {path}")
            while True:
                chunk = data.read(8)
                require(len(chunk) == 8, f"No lossless VP8L chunk in {path}")
                if chunk[:4] == b"VP8L":
                    break
                require(chunk[:4] != b"VP8 ", f"Lossy image payload in {path}")
                length = int.from_bytes(chunk[4:], "little")
                data.seek(length + length % 2, 1)
    return pixels


def verify_sprites(image, grid, old, tokens, palette, filename):
    h, w = grid.shape
    sheet = image.reshape(h, 16, w, 16, 4).swapaxes(1, 2)
    valid = grid >= 0
    require(not sheet[~valid].any(), f"Water or padding pixels in {filename}")
    pixels = tokens[old[grid[valid]]].reshape(-1, 16, 16)
    sprites = sheet[valid]
    require(np.array_equal(sprites[..., 3], (pixels != 0) * 255), f"Wrong sprite alpha in {filename}")
    require(np.array_equal(sprites[..., :3], palette[pixels]), f"Wrong sprite RGB in {filename}")


def verify(out, layout, data, workers, base_only):
    meta = json.loads((out / "meta.json").read_text(encoding="utf-8"))
    w, h, count = (meta[k] for k in ("width", "height", "count"))
    require(all(type(v) is int and v > 0 for v in (w, h, count)), "Invalid map dimensions or count")
    require((out / "grid.bin").stat().st_size == w * h * 4, "Wrong grid.bin length")
    require((out / "regions.bin").stat().st_size == w * h, "Wrong regions.bin length")
    grid = np.fromfile(out / "grid.bin", dtype="<i4").reshape(h, w)
    regions = np.fromfile(out / "regions.bin", dtype=np.uint8).reshape(h, w)
    with np.load(layout, allow_pickle=False) as color_layout:
        old = color_layout["grid"].ravel()
    tokens = np.load(data / "tokens.npy", mmap_mode="r", allow_pickle=False)
    palette = np.load(data / "palette.npy", allow_pickle=False)
    require(len(tokens) == count, "Metadata image count does not match the corpus")
    expected_cells = np.flatnonzero(old >= 0)
    require(len(expected_cells) == count and np.array_equal(np.sort(old[expected_cells]), np.arange(count)),
            "Color grid is not a bijection")
    land = grid >= 0
    require(np.all(grid[~land] == -1), "Grid water must be -1")
    require(np.array_equal(np.sort(grid[land]), expected_cells), "Lost or duplicated color-map cells")
    require(np.array_equal(regions != 255, land), "Region water does not match grid water")
    overview = read_image(out / "overview.png", (w, h))
    require(np.all(overview[land, 3] == 255) and not overview[~land].any(), "Wrong overview alpha or water RGB")
    entries = meta["regions"]
    require(15 <= len(entries) <= 28, "Expected 15–28 regions")
    counts = np.bincount(regions[land], minlength=len(entries))
    require(len(counts) == len(entries), "Unknown region ID in the grid")
    for rid, region in enumerate(entries):
        x, y = region["x"], region["y"]
        require(region["id"] == rid and region["count"] == counts[rid], f"Wrong metadata for region {rid}")
        require(0 <= x < w and 0 <= y < h and regions[y, x] == rid, f"Invalid anchor for region {rid}")
        require(all(isinstance(region[key], str) and region[key].strip() for key in ("en", "zh", "query")),
                f"Missing metadata text for region {rid}")

    samples = np.asarray(json.loads((out / "samples.json").read_text(encoding="utf-8")))
    require(samples.shape == (4096, 3) and samples.dtype.kind == "i", "Wrong samples table shape or type")
    cells, old_cells, sample_regions = samples.T
    require(np.all((cells >= 0) & (cells < w * h)) and len(np.unique(cells)) == 4096, "Invalid sample positions")
    require(np.array_equal(grid.ravel()[cells], old_cells) and np.array_equal(regions.ravel()[cells], sample_regions),
            "Samples do not match the map")
    require(np.all(old_cells >= 0), "Samples contain water")
    require(set(sample_regions[:100]) == set(range(len(entries))), "Landmarks omit a region")
    verify_sprites(read_image(out / "samples.webp", (1024, 1024), True),
                   old_cells.reshape(64, 64), old, tokens, palette, "samples.webp")

    components, _ = ndimage.label(land)
    sizes = np.bincount(components.ravel())[1:]
    mainland_sizes = sizes[sizes >= 0.06 * count]
    require(4 <= len(mainland_sizes) <= 6, "Expected 4–6 large connected landmasses")
    landmark_xy = np.column_stack((cells[:100] % w, cells[:100] // w))
    gap = cKDTree(landmark_xy).query(landmark_xy, k=2)[0][:, 1]
    all_xy = np.column_stack((cells % w, cells // w))
    land_y, land_x = np.nonzero(land)
    distance = cKDTree(all_xy).query(np.column_stack((land_x, land_y)), workers=workers)[0]
    print(f"Base verified: {count:,} original IDs, {len(entries)} regions, {len(mainland_sizes)} main landmasses; "
          f"nearest landmarks ≥ {gap.min():.1f} cells, 95% of land within {np.quantile(distance, 0.95):.1f} "
          "cells of a sample", flush=True)
    if base_only:
        return

    for y in range(0, h, 512):
        for x in range(0, w, 512):
            cells = grid[y+4:y+512:8, x+4:x+512:8]
            ids = np.full((64, 64), -1, dtype=np.int32)
            ids[:cells.shape[0], :cells.shape[1]] = cells
            name = out / "districts" / f"{x//512}_{y//512}.webp"
            verify_sprites(read_image(name, (1024, 1024), True), ids, old, tokens, palette, name)

    jobs = []
    tiles = out / "tiles"
    for y in range(0, h, 32):
        for x in range(0, w, 32):
            cells = grid[y:y + 32, x:x + 32]
            if (cells >= 0).any():
                jobs.append((tiles / f"{x // 32}_{y // 32}.webp", cells))
    require(set(tiles.glob("*.webp")) == {path for path, _ in jobs}, "Missing or stale tiles")

    def check_tile(job):
        path, cells = job
        padded = np.full((32, 32), -1, dtype=np.int32)
        padded[:cells.shape[0], :cells.shape[1]] = cells
        verify_sprites(read_image(path, (512, 512), True), padded, old, tokens, palette, path.name)

    with ThreadPoolExecutor(max_workers=workers) as executor:
        for i, _ in enumerate(executor.map(check_tile, jobs), 1):
            if i % 400 == 0 or i == len(jobs):
                print(f"Pixel-verified {i:,}/{len(jobs):,} lossless tiles", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--layout", type=Path, required=True)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--base-only", action="store_true")
    args = parser.parse_args()
    verify(args.out, args.layout, args.data, args.workers, args.base_only)
