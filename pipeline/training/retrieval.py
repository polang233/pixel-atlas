"""Independent cosine retrieval and teacher-agreement metrics."""

from collections import defaultdict

import numpy as np


def normalize(features):
    features = np.asarray(features, dtype=np.float32)
    norms = np.linalg.norm(features, axis=-1, keepdims=True)
    if not np.isfinite(norms).all() or np.any(norms <= 0):
        raise ValueError("Expected finite, nonzero retrieval vectors")
    return features / norms


def cosine_scores(query_vectors, image_vectors):
    # Some BLAS builds raise floating-point flags even for finite unit-vector products.
    with np.errstate(over="ignore", invalid="ignore", divide="ignore"):
        scores = query_vectors @ image_vectors.T
    if not np.isfinite(scores).all():
        raise ValueError("Non-finite cosine similarity")
    return scores


def ranked_rows(scores, k):
    """Sort by descending score and break ties by increasing candidate row."""
    subset = np.argpartition(scores, scores.shape[1] - k, axis=1)[:, -k:]
    ranked = np.empty_like(subset)
    for index, (row, candidates) in enumerate(zip(scores, subset)):
        cutoff = row[candidates].min()
        better = candidates[row[candidates] > cutoff]
        tied = np.flatnonzero(row == cutoff)[:k - len(better)]
        selected = np.concatenate((better, tied))
        ranked[index] = selected[np.lexsort((selected, -row[selected]))]
    return ranked


def caption_metrics(encode, corpus, ids, images, query_batch=128):
    bank = normalize(images[corpus.image_row[ids]])
    metrics = {}
    for language in ("en", "zh"):
        # Keep all candidate images, even when only a subset has Chinese captions.
        positions = np.asarray([i for i, idx in enumerate(ids) if language == "en" or idx in corpus.translations])
        if not len(positions):
            raise ValueError(f"No {language} queries in caption pool")
        texts = [
            corpus.captions[idx] if language == "en" else corpus.translations[idx]["zh"]
            for idx in ids[positions]
        ]
        features = normalize(encode(texts))
        hits = {1: 0, 10: 0}
        for offset in range(0, len(positions), query_batch):
            scores = cosine_scores(features[offset:offset + query_batch], bank)
            rows = ranked_rows(scores, min(10, len(ids)))
            expected = positions[offset:offset + len(rows), None]
            for k in hits:
                hits[k] += int((rows[:, :k] == expected).any(axis=1).sum())
        metrics[language] = {f"top{k}": count / len(positions) for k, count in hits.items()}
    return metrics


def full_index_topk(features, images, k, chunk_size):
    """Search every author-vector row while keeping the score matrix bounded."""
    if not 1 <= k <= len(images) or chunk_size < 1:
        raise ValueError("Invalid index size, chunk size or k")
    features = normalize(features)
    best_rows = np.empty((len(features), 0), dtype=np.int64)
    best_scores = np.empty((len(features), 0), dtype=np.float32)
    for offset in range(0, len(images), chunk_size):
        scores = cosine_scores(features, normalize(images[offset:offset + chunk_size]))
        local = ranked_rows(scores, min(k, scores.shape[1]))
        # Earlier chunks have smaller global row IDs, including all tied incumbents.
        merged_rows = np.concatenate((best_rows, local + offset), axis=1)
        merged_scores = np.concatenate((best_scores, np.take_along_axis(scores, local, axis=1)), axis=1)
        order = np.lexsort((merged_rows, -merged_scores), axis=1)[:, :k]
        best_rows = np.take_along_axis(merged_rows, order, axis=1)
        best_scores = np.take_along_axis(merged_scores, order, axis=1)
    return best_rows, best_scores


def query_metrics(queries, images, reference_vectors, reference_rows, reference_scores, candidate_rows):
    reference_mean = reference_scores.mean(axis=1)
    judged = np.einsum("qd,qkd->qk", normalize(reference_vectors), normalize(images[candidate_rows]))
    groups = defaultdict(list)
    details = []
    for query, expected, actual, numerator, denominator in zip(
        queries, reference_rows, candidate_rows, judged.mean(axis=1), reference_mean
    ):
        overlap = len(set(expected) & set(actual)) / len(expected)
        ratio = None if abs(denominator) <= 1e-8 else float(numerator / denominator)
        row = {"id": query["id"], "overlap_at_20": overlap, "relevance_ratio": ratio}
        details.append(row)
        groups["overall"].append(row)
        groups[query["category"]].append(row)
    summary = {}
    for name, rows in groups.items():
        ratios = [row["relevance_ratio"] for row in rows if row["relevance_ratio"] is not None]
        summary[name] = {
            "count": len(rows),
            "overlap_at_20": float(np.mean([row["overlap_at_20"] for row in rows])),
            "relevance_ratio": float(np.mean(ratios)) if ratios else None,
            "ratio_count": len(ratios),
        }
    return summary, details
