"""Export style candidates from a local semantic search generation."""

import argparse
import gzip
from hashlib import sha256
import json
from pathlib import Path
import tempfile

import numpy as np

from review import make_report

DIMENSION = 256


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def style_vectors(generation):
    words = read_json(generation / "words.json")
    first = len(words["words"])
    rows = words["styles"]
    if not 1 <= len(rows) <= 32 or sorted(rows.values()) != list(range(first, first + len(rows))):
        raise ValueError("Expected 1–32 styles in distinct vocabulary rows following the words")
    styles = sorted(rows, key=rows.__getitem__)
    packed = np.fromfile(generation / "words.bin", dtype=np.int8)
    if packed.size != (first + len(styles)) * DIMENSION:
        raise ValueError("Invalid words.bin size")
    vectors = packed.reshape(-1, DIMENSION)[first:].astype(np.float32)
    norms = np.linalg.norm(vectors.astype(np.float64), axis=1)
    if np.any(norms == 0):
        raise ValueError("Style vectors must be nonzero")
    return styles, vectors, norms


def score_images(generation, manifest, grid, text, text_norms):
    count = manifest["count"]
    sizes = manifest["sizes"]
    if count < 100 or any(size < 0 for size in sizes) or sum(sizes) != count:
        raise ValueError("Expected at least 100 images and shard sizes that sum to the image count")
    if grid.ndim != 2 or grid.size != manifest["cellCount"] or grid.dtype.kind != "i":
        raise ValueError("Layout must be a two-dimensional signed integer grid matching the index")
    flat = grid.ravel()
    populated = np.flatnonzero(flat >= 0)
    if not np.array_equal(np.sort(flat[populated]), np.arange(count)):
        raise ValueError("Layout must map each original ID to exactly one cell")
    cells_by_id = np.empty(count, dtype=np.int64)
    cells_by_id[flat[populated]] = populated

    scores = np.empty((len(text), count), dtype=np.float64)
    subjects = np.empty(count, dtype=np.uint32)
    seen = np.zeros(count, dtype=bool)
    for shard, size in enumerate(sizes):
        if size == 0:
            continue
        path = generation / "shards" / f"{shard}.bin"
        packed = path.read_bytes()
        if len(packed) != size * (12 + DIMENSION):
            raise ValueError(f"Invalid shard size: {shard}")
        cells = np.frombuffer(packed, dtype="<u4", count=size)
        labels = np.frombuffer(packed, dtype="<u4", count=size, offset=4 * size)
        inverse = np.frombuffer(packed, dtype="<f4", count=size, offset=8 * size)
        if (np.any(cells >= flat.size) or np.any(labels >= len(manifest["subjects"]))
                or np.any(~np.isfinite(inverse) | (inverse <= 0))):
            raise ValueError(f"Invalid cells, subjects, or inverse norms in shard {shard}")
        ids = flat[cells]
        if np.any(ids < 0) or np.any(seen[ids]) or len(np.unique(ids)) != size:
            raise ValueError(f"Hole or duplicate original ID in shard {shard}")
        images = np.frombuffer(packed, dtype=np.int8, offset=12 * size).reshape(size, DIMENSION)
        # A 256-term int8 dot product fits exactly in float32. Apply norms in float64.
        # Accelerate can surface stale floating-point flags to NumPy on Apple Silicon.
        with np.errstate(divide="ignore", over="ignore", invalid="ignore"):
            dots = text @ images.astype(np.float32).T
        if not np.isfinite(dots).all():
            raise ValueError(f"Non-finite dot product in shard {shard}")
        scores[:, ids] = dots.astype(np.float64) * inverse / text_norms[:, None]
        subjects[ids] = labels
        seen[ids] = True
    if not seen.all():
        raise ValueError("Index must cover every original ID")
    return scores, subjects, cells_by_id


def rank_styles(styles, scores, subjects, subject_names, sample_count):
    count = scores.shape[1]
    quota = count // 100
    examples = min(sample_count, quota)
    masks = np.zeros(count, dtype="<u4")
    cardinality = np.zeros(count, dtype=np.uint8)
    statistics = {}
    samples = {}
    for bit, (style, values) in enumerate(zip(styles, scores)):
        # Input is in original-ID order, so a stable sort resolves ties by ID.
        ranked = np.argsort(-values, kind="stable")
        selected = ranked[:quota]
        masks[selected] |= np.uint32(1 << bit)
        cardinality[selected] += 1
        cutoff = float(values[ranked[quota - 1]])
        frequencies = np.bincount(subjects[selected], minlength=len(subject_names))
        common = np.argsort(-frequencies, kind="stable")[:3]
        statistics[style] = {
            "candidateCount": quota,
            "cutoffScore": cutoff,
            "highestExcludedScore": float(values[ranked[quota]]),
            "cutoffTieCount": int(np.count_nonzero(values == cutoff)),
            "topSubjects": [
                {"subject": subject_names[i], "count": int(frequencies[i])}
                for i in common if frequencies[i]
            ],
        }
        samples[style] = {
            "Highest scores": (0, ranked[:examples].copy()),
            "Just inside the cutoff": (quota - examples, ranked[quota - examples:quota].copy()),
            "Just outside the cutoff": (quota, ranked[quota:quota + examples].copy()),
        }
    histogram = np.bincount(cardinality, minlength=len(styles) + 1).tolist()
    return masks, histogram, statistics, samples


def export(index, layout, atlas, output, report, scratch, sample_count):
    manifest = read_json(index / "manifest.json")
    generation_id = manifest["generation"]
    if manifest["version"] != 1 or manifest["dimension"] != DIMENSION:
        raise ValueError("Expected a version 1 semantic search index with 256 dimensions")
    generation = index / generation_id
    styles, text, norms = style_vectors(generation)
    with np.load(layout, allow_pickle=False) as data:
        grid = data["grid"]
    layout_hash = sha256(grid.astype("<i4").tobytes()).hexdigest()
    if manifest.get("layoutSha256", layout_hash) != layout_hash:
        raise ValueError("Color layout does not match the image index")
    scores, subjects, cells = score_images(generation, manifest, grid, text, norms)
    masks, histogram, statistics, samples = rank_styles(
        styles, scores, subjects, manifest["subjects"], sample_count,
    )
    labels = masks.tobytes()
    metadata = {
        "version": 1,
        "styles": styles,
        "count": len(masks),
        "generation": generation_id,
        "encoding": "uint32-le-bitmask",
        "order": "original-dataset-id",
        "score": "cosine-int8",
        "topFraction": 0.01,
        "quotaRounding": "floor",
        "tieBreak": "original-id-ascending",
        "labelCardinality": histogram,
        "perStyle": statistics,
        "labelsSha256": sha256(labels).hexdigest(),
        "layoutSha256": layout_hash,
    }
    html = make_report(atlas, grid.shape, metadata, scores, subjects, manifest["subjects"], cells, samples)
    for directory in (output, report.parent, scratch):
        directory.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=scratch) as temporary:
        stage = Path(temporary)
        (stage / "labels.bin").write_bytes(labels)
        (stage / "labels.bin.gzip").write_bytes(gzip.compress(labels, compresslevel=5, mtime=0))
        (stage / "metadata.json").write_text(json.dumps(metadata, indent=2) + "\n", encoding="utf-8")
        (stage / "review.html").write_text(html, encoding="utf-8")
        (stage / "review.html").replace(report)
        (stage / "labels.bin").replace(output / "labels.bin")
        (stage / "labels.bin.gzip").replace(output / "labels.bin.gzip")
        (stage / "metadata.json").replace(output / "metadata.json")
    print(f"{generation_id}: {len(masks):,} images, {len(styles)} styles, "
          f"{len(masks) // 100:,} candidates per style, {len(masks) - histogram[0]:,} labeled images")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", type=Path, default=Path("public/atlas/semantic/search"))
    parser.add_argument("--layout", type=Path, default=Path("pipeline/.cache/layout.npz"))
    parser.add_argument("--atlas", type=Path, default=Path("public/atlas"))
    parser.add_argument("--output", type=Path, default=Path("public/atlas/semantic/styles"))
    parser.add_argument("--report", type=Path, default=Path(".local/semantic/style-check.html"))
    parser.add_argument("--scratch", type=Path, default=Path(".local/semantic"))
    parser.add_argument("--samples-per-group", type=int, default=8)
    args = parser.parse_args()
    if args.samples_per_group < 1:
        parser.error("--samples-per-group must be positive")
    export(args.index, args.layout, args.atlas, args.output, args.report, args.scratch, args.samples_per_group)


if __name__ == "__main__":
    main()
