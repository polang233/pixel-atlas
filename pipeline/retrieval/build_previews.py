"""Build lossless sprite sheets in the active search generation's shard order."""
import argparse
import filecmp
import math
import os
import re
from pathlib import Path
from tempfile import TemporaryDirectory

from build_images import CELL_BLOCK, DIM, OFFSET_BITS, read_json, write_json

import numpy as np
from PIL import Image

SPRITE_SIZE = 16
PREVIEW_VERSION = 1
SCRATCH = Path(__file__).resolve().parents[2] / ".local"


def load_layout(path, count, cell_count):
    with np.load(path, allow_pickle=False) as layout:
        grid = layout["grid"]
    if grid.ndim != 2 or grid.size != cell_count or grid.dtype.kind != "i":
        raise ValueError("Layout does not match the search index cell grid")
    ids = grid[grid >= 0]
    if not np.array_equal(np.sort(ids), np.arange(count)):
        raise ValueError("Layout must contain every dataset ID exactly once")
    return grid.ravel()


def read_shard_ids(directory, shard, size, grid, locations):
    path = directory / "shards" / f"{shard}.bin"
    if path.stat().st_size != size * (12 + DIM):
        raise ValueError(f"Invalid image shard size: {path}")
    cells = np.fromfile(path, dtype="<u4", count=size)
    expected = (shard << OFFSET_BITS) | np.arange(size, dtype=np.uint32)
    if cells.max() >= len(grid) or not np.array_equal(locations[cells], expected):
        raise ValueError(f"Cell locators do not match image shard {shard}")
    ids = grid[cells]
    if ids.min() < 0:
        raise ValueError(f"Image shard {shard} points to a hole in the layout")
    return ids


def write_sheet(path, ids, tokens, palette):
    columns = math.isqrt(len(ids) - 1) + 1
    rows = math.ceil(len(ids) / columns)
    pixels = np.zeros((rows * columns, SPRITE_SIZE, SPRITE_SIZE), dtype=np.uint16)
    pixels[:len(ids)] = tokens[ids].reshape(-1, SPRITE_SIZE, SPRITE_SIZE)
    pixels = pixels.reshape(rows, columns, SPRITE_SIZE, SPRITE_SIZE)
    pixels = pixels.transpose(0, 2, 1, 3).reshape(rows * SPRITE_SIZE, columns * SPRITE_SIZE)
    Image.fromarray(palette[pixels]).save(path, lossless=True, method=4, exact=True)


def install_sheets(stage, destination):
    try:
        stage.rename(destination)
    except OSError:
        if not destination.is_dir():
            raise
        names = {path.name for path in stage.iterdir()}
        if names != {path.name for path in destination.iterdir()} or not all(
            filecmp.cmp(stage / name, destination / name, shallow=False) for name in names
        ):
            raise ValueError(f"Existing preview sheets differ: {destination}") from None


def build(index, layout, data):
    manifest_path = index / "manifest.json"
    manifest = read_json(manifest_path)
    generation = manifest["generation"]
    sizes = manifest["sizes"]
    count = manifest["count"]
    preview_version = manifest.get("previews", PREVIEW_VERSION)
    if (
        manifest["version"] != 1 or manifest["dimension"] != DIM
        or not re.fullmatch(r"v1-[a-f0-9]{12}", generation)
        or type(preview_version) is not int or preview_version != PREVIEW_VERSION
        or len(sizes) != 4096 or sum(sizes) != count
        or any(size < 0 or size > (16383 // SPRITE_SIZE) ** 2 for size in sizes)
    ):
        raise ValueError("Unsupported search index for preview sheets")
    directory = index / generation
    cell_count = manifest["cellCount"]
    grid = load_layout(layout, count, cell_count)
    locations = np.concatenate([
        np.fromfile(directory / "cells" / f"{start // CELL_BLOCK}.bin", dtype="<u4")
        for start in range(0, cell_count, CELL_BLOCK)
    ])
    if len(locations) != cell_count:
        raise ValueError("Unexpected length of cell locators")
    tokens = np.load(data / "tokens.npy", mmap_mode="r", allow_pickle=False)
    colors = np.load(data / "palette.npy", allow_pickle=False)
    if tokens.shape != (count, SPRITE_SIZE ** 2) or tokens.dtype != np.uint16:
        raise ValueError("Expected one row of 16x16 palette tokens per dataset ID")
    if colors.ndim != 2 or colors.shape[1] != 3 or colors.dtype != np.uint8 or not len(colors):
        raise ValueError("Expected an RGB byte palette")
    palette = np.full((len(colors), 4), 255, dtype=np.uint8)
    palette[:, :3] = colors
    palette[0, 3] = 0

    SCRATCH.mkdir(exist_ok=True)
    with TemporaryDirectory(prefix="search-previews-", dir=SCRATCH) as scratch:
        stage = Path(scratch) / "previews"
        stage.mkdir()
        total_bytes = 0
        for shard, size in enumerate(sizes):
            if size:
                ids = read_shard_ids(directory, shard, size, grid, locations)
                path = stage / f"{shard}.webp"
                write_sheet(path, ids, tokens, palette)
                total_bytes += path.stat().st_size
            if (shard + 1) % 512 == 0:
                print(f"Packed {shard + 1:,}/{len(sizes):,} shards", flush=True)

        updated = {**manifest, "previews": PREVIEW_VERSION}
        temporary_manifest = Path(scratch) / "manifest.json"
        write_json(temporary_manifest, updated)
        if read_json(manifest_path) not in (manifest, updated):
            raise ValueError("Active search manifest changed during preview build")
        install_sheets(stage, directory / "previews")
        current = read_json(manifest_path)
        if current != updated:
            if current != manifest:
                raise ValueError("Active search manifest changed during preview build")
            temporary_manifest.replace(manifest_path)
    print(f"{generation}: {count:,} sprites across {sum(size > 0 for size in sizes):,} sheets,"
          f" {total_bytes / 1e6:.2f} MB", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", required=True, type=Path)
    parser.add_argument("--layout", required=True, type=Path)
    parser.add_argument("--data", required=True, type=Path)
    args = parser.parse_args()
    build(args.index, args.layout, args.data)


if __name__ == "__main__":
    main()
