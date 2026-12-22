"""Build the full, sharded TinyCLIP image index from local atlas data."""
import argparse
from hashlib import sha256
import json
import os
import time
from pathlib import Path

for name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ[name] = os.environ.get("RETRIEVAL_THREADS", "2")

import numpy as np

DIM = 256
FANOUT = 64
CELL_BLOCK = 16384
LOCK_BLOCK = 64
OFFSET_BITS = 20


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


def normalize(values):
    norms = np.linalg.norm(values, axis=1, keepdims=True)
    if not np.all(np.isfinite(norms) & (norms > 0)):
        raise ValueError("Source vectors must be finite and nonzero")
    return values / norms


def multiply(a, b):
    # Accelerate can surface stale floating-point flags to NumPy on Apple Silicon.
    with np.errstate(divide="ignore", over="ignore", invalid="ignore"):
        result = a @ b
    if not np.all(np.isfinite(result)):
        raise ValueError("Non-finite dot product in image index")
    return result


def quantize(values):
    scale = 127 / np.abs(values).max(axis=1, keepdims=True)
    quantized = np.rint(values * scale).astype(np.int8)
    inverse_norm = 1 / np.linalg.norm(quantized.astype(np.float32), axis=1)
    return quantized, inverse_norm


def train_centers(values, count, rng, iterations):
    if len(values) < count:
        raise ValueError(f"Only {len(values)} samples for {count} centroids")
    centers = values[rng.choice(len(values), count, replace=False)]
    for _ in range(iterations):
        labels = multiply(values, centers.T).argmax(axis=1)
        order = np.argsort(labels, kind="stable")
        sizes = np.bincount(labels, minlength=count)
        starts = np.r_[0, sizes.cumsum()]
        for i in range(count):
            if sizes[i]:
                centers[i] = values[order[starts[i]:starts[i + 1]]].mean(axis=0)
            else:
                centers[i] = values[rng.integers(len(values))]
        centers = normalize(centers)
    return centers


def train(vectors, rng):
    sample_ids = np.sort(rng.choice(len(vectors), min(len(vectors), 98304), replace=False))
    sample = normalize(vectors[sample_ids].astype(np.float32))
    coarse = train_centers(sample, FANOUT, rng, 14)
    coarse_labels = multiply(sample, coarse.T).argmax(axis=1)
    fine = []
    for group in range(FANOUT):
        members = sample[coarse_labels == group]
        if len(members) < 256:
            nearest = np.argpartition(multiply(sample, coarse[group]), -256)[-256:]
            members = sample[nearest]
        fine.append(train_centers(members, FANOUT, rng, 12))
    return coarse, np.stack(fine)


def assign(vectors, coarse, fine):
    assignments = np.empty(len(vectors), dtype=np.uint16)
    for start in range(0, len(vectors), 8192):
        batch = vectors[start:start + 8192].astype(np.float32)
        candidates = np.argpartition(multiply(batch, coarse.T), -2, axis=1)[:, -2:]
        best = np.full(len(batch), -np.inf, dtype=np.float32)
        labels = assignments[start:start + len(batch)]
        for group in np.unique(candidates):
            rows = np.flatnonzero((candidates == group).any(axis=1))
            scores = multiply(batch[rows], fine[group].T)
            nearest = scores.argmax(axis=1)
            score = scores[np.arange(len(rows)), nearest]
            take = score > best[rows]
            labels[rows[take]] = group * FANOUT + nearest[take]
            best[rows[take]] = score[take]
    return assignments


def atlas_rows(data, layout, count):
    split = np.load(data / "split.npy", allow_pickle=False)
    if split.shape != (count,) or not np.all((split == 0) | (split == 1)):
        raise ValueError("Expected split.npy to cover exactly the train and validation rows")
    row_to_id = np.r_[np.flatnonzero(split == 0), np.flatnonzero(split == 1)]
    with np.load(layout, allow_pickle=False) as atlas:
        grid = atlas["grid"]
    if grid.ndim != 2 or not np.issubdtype(grid.dtype, np.signedinteger):
        raise ValueError("Expected a two-dimensional integer atlas grid")
    cells = np.flatnonzero(grid.ravel() >= 0)
    ids = grid.ravel()[cells]
    if len(cells) != count or ids.max() >= count or len(np.unique(ids)) != count:
        raise ValueError("Atlas grid must map every dataset ID to exactly one cell")
    cell_of = np.empty(count, dtype=np.uint32)
    cell_of[ids] = cells

    labels = read_json(data / "objects.json")
    if len(labels) != count or not all(isinstance(label, str) for label in labels):
        raise ValueError("Expected one subject string per dataset ID")
    subjects = sorted(set(labels))
    subject_ids = {label: i for i, label in enumerate(subjects)}
    label_of = np.fromiter((subject_ids[label] for label in labels), dtype=np.uint32, count=count)
    return cell_of[row_to_id], label_of[row_to_id], subjects, grid.size


def write_index(stage, vectors, fine, assignments, cells, labels, subjects, cell_count, layout_hash):
    for part in ("shards", "cells", "locks"):
        (stage / part).mkdir(exist_ok=True)
    centers = fine.reshape(-1, DIM)
    quantized_centers, center_scale = quantize(centers)
    with (stage / "centroids.bin").open("wb") as out:
        center_scale.astype("<f4").tofile(out)
        quantized_centers.tofile(out)
    order = np.argsort(assignments, kind="stable")
    sizes = np.bincount(assignments, minlength=len(centers))
    starts = np.r_[0, sizes.cumsum()]
    if sizes.max() >= 1 << OFFSET_BITS:
        raise ValueError("Shard exceeds the cell locator's offset capacity")
    locations = np.full(cell_count, 0xFFFFFFFF, dtype=np.uint32)
    postings = [[] for _ in subjects]
    for cluster, size in enumerate(sizes):
        if not size:
            continue
        rows = order[starts[cluster]:starts[cluster + 1]]
        shard_cells, shard_labels = cells[rows], labels[rows]
        values = normalize(vectors[rows].astype(np.float32))
        quantized, inverse_norm = quantize(values)
        locations[shard_cells] = (cluster << OFFSET_BITS) | np.arange(size, dtype=np.uint32)
        unique, counts = np.unique(shard_labels, return_counts=True)
        for label, count in zip(unique.tolist(), counts.tolist()):
            postings[label].append([cluster, count])
        with (stage / "shards" / f"{cluster}.bin").open("wb") as out:
            shard_cells.astype("<u4").tofile(out)
            shard_labels.astype("<u4").tofile(out)
            inverse_norm.astype("<f4").tofile(out)
            quantized.tofile(out)
    for start in range(0, cell_count, CELL_BLOCK):
        locations[start:start + CELL_BLOCK].astype("<u4").tofile(stage / "cells" / f"{start // CELL_BLOCK}.bin")
    for start in range(0, len(subjects), LOCK_BLOCK):
        write_json(stage / "locks" / f"{start // LOCK_BLOCK}.json", postings[start:start + LOCK_BLOCK])
    write_json(stage / "images.json", {
        "layoutSha256": layout_hash,
        "dimension": DIM, "count": len(vectors), "cellCount": cell_count,
        "subjects": subjects, "sizes": sizes.tolist(),
    })
    print(f"Image index: {len(vectors):,} rows, {np.count_nonzero(sizes):,} shards,"
          f" maximum {sizes.max():,} rows per shard", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", required=True, type=Path)
    parser.add_argument("--layout", required=True, type=Path)
    parser.add_argument("--stage", required=True, type=Path)
    args = parser.parse_args()
    start = time.monotonic()
    args.stage.mkdir(parents=True, exist_ok=True)
    vectors = np.load(args.data / "vectors.npy", mmap_mode="r", allow_pickle=False)
    if vectors.ndim != 2 or vectors.shape[1] != DIM or vectors.dtype != np.float16:
        raise ValueError("Expected vectors.npy to contain 256-dimensional FP16 rows")
    cells, labels, subjects, cell_count = atlas_rows(args.data, args.layout, len(vectors))
    print(f"Mapped {len(vectors):,} rows in {time.monotonic() - start:.1f}s", flush=True)
    coarse, fine = train(vectors, np.random.default_rng(225))
    print(f"Trained centroids in {time.monotonic() - start:.1f}s", flush=True)
    assignments = assign(vectors, coarse, fine)
    print(f"Assigned all rows in {time.monotonic() - start:.1f}s", flush=True)
    with np.load(args.layout, allow_pickle=False) as atlas:
        layout_hash = sha256(atlas["grid"].astype("<i4").tobytes()).hexdigest()
    write_index(args.stage, vectors, fine, assignments, cells, labels, subjects, cell_count, layout_hash)
    print(f"Image build finished in {time.monotonic() - start:.1f}s", flush=True)


if __name__ == "__main__":
    main()
