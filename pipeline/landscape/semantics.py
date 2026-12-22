"""Learn semantic neighborhoods from the existing TinyCLIP image vectors."""

import json
from collections import Counter
from pathlib import Path

import numpy as np
from sklearn.cluster import MiniBatchKMeans
from threadpoolctl import threadpool_limits

SEED = 38417
CLUSTERS = 160
DIMENSIONS = 64
BATCH = 16_384


def load_array(data, name):
    return np.load(data / f"{name}.npy", mmap_mode="r", allow_pickle=False)


def vector_order(data):
    split = load_array(data, "split")
    if split.ndim != 1 or not np.isin(split, [0, 1]).all():
        raise ValueError("Expected split.npy with train=0 and validation=1")
    return np.argsort(split, kind="stable").astype(np.int32)


def learn(data, output, report, threads):
    vectors = load_array(data, "vectors")
    order = vector_order(data)
    if vectors.shape != (len(order), 256):
        raise ValueError("Expected one 256-dimensional TinyCLIP vector per original sprite")
    rng = np.random.default_rng(SEED)
    rows = np.sort(rng.choice(len(vectors), min(120_000, len(vectors)), replace=False))
    # Check for actual non-finite values explicitly. Some macOS BLAS builds
    # report floating-point status flags even for bounded, finite products.
    with threadpool_limits(limits=threads), np.errstate(divide="ignore", invalid="ignore", over="ignore"):
        training = vectors[rows].astype(np.float32)
        if not np.isfinite(training).all() or np.max(np.abs(training)) > 1:
            raise ValueError("Expected finite, normalized TinyCLIP embeddings")
        mean = training.mean(axis=0)
        training -= mean
        _, axes = np.linalg.eigh(training.T @ training)
        axes = np.ascontiguousarray(axes[:, -DIMENSIONS:])
        training = unit_rows(training @ axes)
        print(f"Fitting {CLUSTERS} clusters on {len(rows):,} vectors", flush=True)
        model = MiniBatchKMeans(
            n_clusters=CLUSTERS, random_state=SEED, n_init=3, batch_size=2048,
            max_iter=80, max_no_improvement=32, reassignment_ratio=0.002,
        ).fit(training)
        centers = unit_rows(model.cluster_centers_)
        labels = np.empty(len(order), np.uint8)
        relevance = np.empty(len(order), np.float32)
        features = np.lib.format.open_memmap(
            output / "features.npy", mode="w+", dtype=np.float16, shape=(len(order), DIMENSIONS)
        )
        for start in range(0, len(order), BATCH):
            end = min(start + BATCH, len(order))
            ids = order[start:end]
            reduced = unit_rows((vectors[start:end].astype(np.float32) - mean) @ axes)
            scores = reduced @ centers.T
            if not np.isfinite(scores).all():
                raise ValueError(f"Non-finite vector scores in rows {start}:{end}")
            nearest = scores.argmax(axis=1)
            features[ids] = reduced
            labels[ids] = nearest
            relevance[ids] = scores[np.arange(len(ids)), nearest]
        features.flush()
    np.savez(output / "clusters.npz", labels=labels, relevance=relevance, centers=centers)
    describe(data, report, labels, relevance)
    print(f"Clustered {len(order):,} sprites", flush=True)


def unit_rows(rows):
    return rows / np.maximum(np.linalg.norm(rows, axis=1, keepdims=True), 1e-12)


def describe(data, report, labels, relevance):
    with (data / "objects.json").open(encoding="utf-8") as file:
        objects = json.load(file)
    if len(objects) != len(labels):
        raise ValueError("Object labels and image vectors describe different datasets")
    with report.open("w", encoding="utf-8") as file:
        for label in range(CLUSTERS):
            ids = np.flatnonzero(labels == label)
            common = Counter(objects[i] for i in ids).most_common(8)
            ranked = ids[np.argsort(-relevance[ids], kind="stable")][:100]
            examples = list(dict.fromkeys(objects[i] for i in ranked))[:8]
            print(f"{label:3} {len(ids):6}  {', '.join(name for name, _ in common)}"
                  f"  |  {', '.join(examples)}", file=file)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--scratch", type=Path, required=True)
    args = parser.parse_args()
    args.scratch.mkdir(parents=True, exist_ok=True)
    learn(args.data, args.scratch, args.scratch / "clusters.txt", 4)
