"""Verify full index coverage and measure raw IVF recall against exact FP16 search."""
import argparse
from pathlib import Path

from build_images import CELL_BLOCK, DIM, LOCK_BLOCK, OFFSET_BITS, atlas_rows, multiply, normalize, read_json

import numpy as np


def shard_from(path, count):
    with path.open("rb") as source:
        cells = np.fromfile(source, dtype="<u4", count=count)
        subjects = np.fromfile(source, dtype="<u4", count=count)
        inverse = np.fromfile(source, dtype="<f4", count=count)
        data = np.fromfile(source, dtype=np.int8).reshape(count, DIM)
    return cells, subjects, data, inverse


def verify(directory, vectors, cells, labels, subjects, cell_count, manifest):
    assert len(vectors) == manifest["count"]
    assert manifest["cellCount"] == cell_count
    assert subjects == manifest["subjects"]
    sizes = manifest["sizes"]
    assert sum(sizes) == len(vectors)
    row_for_cell = np.full(cell_count, -1, dtype=np.int32)
    row_for_cell[cells] = np.arange(len(vectors), dtype=np.int32)
    locations = np.concatenate([
        np.fromfile(directory / "cells" / f"{start // CELL_BLOCK}.bin", dtype="<u4")
        for start in range(0, cell_count, CELL_BLOCK)
    ])
    assert len(locations) == cell_count
    assert np.all(locations[row_for_cell < 0] == 0xFFFFFFFF)
    seen = np.zeros(cell_count, dtype=bool)
    postings = [[] for _ in subjects]
    min_cosine = 1.0
    for shard, count in enumerate(sizes):
        if count == 0:
            continue
        shard_cells, shard_labels, values, inverse = shard_from(directory / "shards" / f"{shard}.bin", count)
        rows = row_for_cell[shard_cells]
        assert np.all(rows >= 0)
        assert len(np.unique(shard_cells)) == count and not seen[shard_cells].any()
        assert np.array_equal(shard_labels, labels[rows])
        expect = (shard << OFFSET_BITS) | np.arange(count, dtype=np.uint32)
        assert np.array_equal(locations[shard_cells], expect)
        unique, counts = np.unique(shard_labels, return_counts=True)
        for label, frequency in zip(unique.tolist(), counts.tolist()):
            postings[label].append([shard, frequency])
        seen[shard_cells] = True
        reference = normalize(vectors[rows].astype(np.float32))
        actual = values.astype(np.float32) * inverse[:, None]
        assert np.allclose(np.linalg.norm(actual, axis=1), 1, atol=2e-6)
        min_cosine = min(min_cosine, np.einsum("ij,ij->i", reference, actual).min())
    assert np.array_equal(seen, row_for_cell >= 0)
    for start in range(0, len(subjects), LOCK_BLOCK):
        assert postings[start:start + LOCK_BLOCK] == read_json(directory / "locks" / f"{start // LOCK_BLOCK}.json")
    assert min_cosine > 0.999
    print(f"Verified every row, cell locator and subject posting. Minimum INT8 cosine: {min_cosine:.6f}", flush=True)


def recall(directory, vectors, cells, manifest):
    rng = np.random.default_rng(1846)
    ids = rng.choice(len(vectors), size=16, replace=False)
    image_queries = normalize(vectors[ids].astype(np.float32))
    text_terms = [
        "cat", "weapon", "red longsword", "cyberpunk cat", "glowing blue mushroom", "wooden chest",
        "robot dog", "medieval knight", "mossy stone statue", "underwater", "dungeon", "western",
        "steampunk", "cthulhu", "candy", "abandoned train station",
    ]
    words = read_json(directory / "words.json")
    word_ids = {word: i for i, word in enumerate(words["words"])}
    word_vectors = np.fromfile(directory / "words.bin", dtype=np.int8).reshape(-1, DIM)
    text_queries = normalize(word_vectors[[word_ids[w] for w in text_terms]].astype(np.float32))
    queries = np.concatenate([image_queries, text_queries])

    with (directory / "centroids.bin").open("rb") as source:
        scales = np.fromfile(source, dtype="<f4", count=len(manifest["sizes"]))
        centers = np.fromfile(source, dtype=np.int8).reshape(-1, DIM).astype(np.float32) * scales[:, None]
    assert np.all(np.isfinite(centers)) and np.allclose(np.linalg.norm(centers, axis=1), 1, atol=2e-6)
    raw = np.empty((len(vectors), len(queries)), dtype=np.float32)
    for start in range(0, len(vectors), 8192):
        batch = normalize(vectors[start:start + 8192].astype(np.float32))
        raw[start:start + len(batch)] = multiply(batch, queries.T)
    raw[ids, np.arange(len(ids))] = -np.inf
    exact = cells[np.argpartition(raw, -20, axis=0)[-20:]].T

    recalls = []
    fetched = []
    sizes = np.array(manifest["sizes"])
    for i, (q, hits) in enumerate(zip(queries, exact)):
        scores = multiply(centers, q)
        scores[sizes == 0] = -np.inf
        probes = np.argpartition(scores, -16)[-16:]
        local_cells, local_scores = [], []
        for probe in probes:
            shard_cells, _, data, inverse = shard_from(directory / "shards" / f"{probe}.bin", sizes[probe])
            local_cells.append(shard_cells)
            local_scores.append(multiply(data.astype(np.float32), q) * inverse)
        local_cells, local_scores = np.concatenate(local_cells), np.concatenate(local_scores)
        if i < len(ids):
            local_scores[local_cells == cells[ids[i]]] = -np.inf
        approx = local_cells[np.argpartition(local_scores, -20)[-20:]]
        recalls.append(len(np.intersect1d(hits, approx)) / 20)
        fetched.append(int(sizes[probes].sum()) * (12 + DIM))
    assert np.mean(recalls) >= 0.75
    print(f"Raw recall@20 across {len(queries)} exact full scans: {np.mean(recalls):.1%}"
          f" (image {np.mean(recalls[:len(ids)]):.1%}, text {np.mean(recalls[len(ids):]):.1%});"
          f" median shard payload {np.median(fetched) / 1e6:.2f} MB", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", required=True, type=Path)
    parser.add_argument("--layout", required=True, type=Path)
    parser.add_argument("--index", required=True, type=Path)
    args = parser.parse_args()
    manifest = read_json(args.index / "manifest.json")
    directory = args.index / manifest["generation"]
    vectors = np.load(args.data / "vectors.npy", mmap_mode="r", allow_pickle=False)
    cells, labels, subjects, cell_count = atlas_rows(args.data, args.layout, len(vectors))
    verify(directory, vectors, cells, labels, subjects, cell_count, manifest)
    recall(directory, vectors, cells, manifest)


if __name__ == "__main__":
    main()
