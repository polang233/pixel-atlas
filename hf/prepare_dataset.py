"""Stage one verified semantic generation in an empty directory. No network access."""

import argparse
import csv
import gzip
import hashlib
import io
import json
import re
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory

if __package__:
    from .captions import DATA, STATS, digest, verify_tiles, write_captions
else:
    from captions import DATA, STATS, digest, verify_tiles, write_captions

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def prepare(atlas, layout, destination, captions=None):
    import numpy as np

    source = atlas / "semantic"
    manifest = read(source / "search/manifest.json")
    generation = manifest["generation"]
    if not re.fullmatch("v1-[a-f0-9]{12}", generation):
        raise ValueError("Unexpected search generation")
    meta = read(source / "map/meta.json")
    styles = read(source / "styles/metadata.json")
    count = meta["count"]
    if styles["generation"] != generation or count != manifest["count"] or count != styles["count"]:
        raise ValueError("Build map, search and style files from the same generation")
    with np.load(layout, allow_pickle=False) as archive:
        old = archive["grid"].ravel()
    layout_hash = hashlib.sha256(old.astype("<i4").tobytes()).hexdigest()
    if any(record.get("layoutSha256") != layout_hash for record in (manifest, meta, styles)):
        raise ValueError("Color layout does not match the map, search or style index")
    grid = np.fromfile(source / "map/grid.bin", dtype="<i4")
    regions = np.fromfile(source / "map/regions.bin", dtype="u1")
    labels = np.fromfile(source / "styles/labels.bin", dtype="<u4")
    if len(grid) != meta["width"] * meta["height"] or len(grid) != len(regions) or len(labels) != count:
        raise ValueError("Grid or label count mismatch")
    if hashlib.sha256(labels.tobytes()).hexdigest() != styles["labelsSha256"]:
        raise ValueError("Style mask checksum mismatch")
    for path in ("map/grid.bin", "map/regions.bin", "styles/labels.bin"):
        if gzip.decompress((source / (path + ".gzip")).read_bytes()) != (source / path).read_bytes():
            raise ValueError(f"Stale browser copy of {path}")
    valid = np.flatnonzero(grid >= 0)
    ids = old[grid[valid]]
    if not np.array_equal(np.sort(ids), np.arange(count)):
        raise ValueError("Every original sprite must have exactly one map position")
    order = valid[np.argsort(ids)]
    names = read(ROOT / "src/i18n/messages/subjects.zh-CN.json")
    subjects = read(atlas / "subjects.json")
    subject_of = np.full(len(old), -1, dtype=np.int32)
    cells = np.fromfile(atlas / "cells.bin", dtype="<u4")
    subject_of[cells] = np.repeat(np.arange(len(subjects)), [n for _, n in subjects])
    if len(np.unique(cells)) != count or (subject_of[grid[valid]] < 0).any():
        raise ValueError("Subject labels do not cover the complete map")
    english = verify_tiles(atlas, old, subject_of, count, index_english=captions is not None)
    (destination / "data").mkdir()
    caption_hashes = None
    if captions is not None:
        caption_hashes = write_captions(captions, destination, english)
        del english
    compressed = gzip.GzipFile(destination / "data/landscape.csv.gz", "wb", compresslevel=4, mtime=0)
    with io.TextIOWrapper(compressed, encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["datasetIndex", "cell", "subject", "subjectZh", "x", "y", "region", "regionEn", "regionZh", "styles"])
        phrases = {}
        for idx, pos in enumerate(order):
            row = meta["regions"][regions[pos]]
            mask = int(labels[idx])
            if mask not in phrases:
                phrases[mask] = "|".join(word for i, word in enumerate(styles["styles"]) if mask & (1 << i))
            y, x = divmod(int(pos), meta["width"])
            en = subjects[subject_of[grid[pos]]][0]
            writer.writerow([idx, int(grid[pos]), en, names[en], x, y, row["id"], row["en"], row["zh"], phrases[mask]])
    out = destination / "atlas/semantic"
    for name in ("map", "styles", "search/" + generation):
        shutil.copytree(source / name, out / name, ignore=shutil.ignore_patterns(".*"))
    shutil.copyfile(source / "search/manifest.json", out / "search/manifest.json")
    shutil.copyfile(source / "search" / generation / "words.json", destination / "vocabulary.json")
    finalize_package(destination, caption_hashes)
    print(f"Verified {count:,} unique sprite IDs in {generation}.")


def card_section(lines, begin, end, include):
    rendered, blocks = [], []
    start = None
    for i, raw in enumerate(lines):
        line = raw.rstrip(b"\r\n")
        if line == begin and start is None:
            start = i + 1
        elif line == end and start is not None:
            content = b"".join(lines[start:i])
            if not content.strip():
                raise ValueError("Empty captions card block")
            blocks.append(content)
            if include:
                rendered.append(content)
            start = None
        elif b"BEGIN CAPTIONS" in line or b"END CAPTIONS" in line:
            raise ValueError("Invalid captions card markers")
        elif start is None:
            if DATA.encode() in line or STATS.encode() in line or re.search(rb"config_name:\s*captions\b", line):
                raise ValueError("Captions must be inside marked card blocks")
            rendered.append(raw)
    if start is not None:
        raise ValueError("Unclosed captions card block")
    return b"".join(rendered), blocks


def dataset_card(card, include):
    """Preserve line endings and support default-only cards predating the markers."""
    lines = card.splitlines(keepends=True)
    boundary = card.splitlines().index(b"---", 1)
    header, configs = card_section(lines[:boundary], b"# BEGIN CAPTIONS", b"# END CAPTIONS", include)
    body, sections = card_section(lines[boundary:], b"<!-- BEGIN CAPTIONS -->", b"<!-- END CAPTIONS -->", include)
    if bool(configs) != bool(sections) or (include and not configs):
        raise ValueError("Missing or incomplete captions card blocks")
    if configs:
        expected = [b"- config_name: captions", b"  data_files:", b"  - split: train", b"    path: " + DATA.encode()]
        if len(configs) != 1 or [s.rstrip() for s in configs[0].splitlines() if s.strip()] != expected:
            raise ValueError("Invalid captions dataset config")
    return header + body


def finalize_package(destination, caption_hashes=None):
    include = caption_hashes is not None
    pending = dict(caption_hashes or {})
    if include and pending.keys() != {DATA, STATS}:
        raise ValueError("Incomplete caption checksums")
    for name in (DATA, STATS):
        path = destination / name
        if path.is_symlink() or path.exists() != include or (include and not path.is_file()):
            raise ValueError("Missing or unexpected captions artifact")
    source_hash = None
    if include:
        if digest(destination / STATS) != pending[STATS]:
            raise ValueError("Caption stats changed during staging")
        source_hash = read(destination / STATS)["sourceSha256"]
    card = dataset_card((ROOT / "hf/dataset/README.md").read_bytes(), include)
    examples = ROOT / "docs/figures/search-examples.png"
    if examples.is_file():
        shutil.copyfile(examples, destination / examples.name)
    else:
        card = b"".join(line for line in card.splitlines(keepends=True)
                        if b"](../../docs/figures/search-examples.png)" not in line)
    card = card.replace(b"../../docs/screenshots/en-explore.png", b"landscape.png")
    (destination / "README.md").write_bytes(card.replace(b"../../docs/figures/", b""))
    shutil.copyfile(ROOT / "docs/screenshots/en-explore.png", destination / "landscape.png")
    figure = ROOT / "docs/figures/search-results-en.svg"
    shutil.copyfile(figure, destination / figure.name)
    shutil.copytree(ROOT / "public/licenses", destination / "licenses")
    with (destination / "SHA256SUMS").open("w", encoding="utf-8", newline="\n") as hashes:
        for path in sorted(destination.rglob("*")):
            if path.is_file() and path != destination / "SHA256SUMS":
                name = path.relative_to(destination).as_posix()
                checksum = digest(path)
                if path.suffix.lower() == ".jsonl" or checksum == source_hash:
                    raise ValueError("Raw JSONL must not be staged")
                if name in pending and pending.pop(name) != checksum:
                    raise ValueError("Caption artifact changed during staging")
                print(checksum, name, sep="  ", file=hashes)
    if pending:
        raise ValueError("Missing caption artifact in SHA256SUMS")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--atlas", type=Path, default=ROOT / "public/atlas")
    parser.add_argument("--layout", type=Path, default=ROOT / "pipeline/.cache/layout.npz")
    parser.add_argument("--captions", type=Path, metavar="PATH",
                        help="Optional UTF-8 machine caption JSONL in original ID order")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.out.exists() or args.out.is_symlink():
        raise FileExistsError(args.out)
    args.out.parent.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=args.out.parent) as tmp:
        stage = Path(tmp) / "dataset"
        stage.mkdir()
        prepare(args.atlas, args.layout, stage, captions=args.captions)
        stage.rename(args.out)


if __name__ == "__main__":
    main()
