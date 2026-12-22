"""Audit raw bilingual retrieval against original sprite labels, without query rewriting."""

import argparse
import hashlib
import json
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

from anchors import DEFAULT_GLOSSARY, zh_key
from data import load_vectors, positive_int, read_captions, read_json, read_jsonl, write_json
from retrieval import full_index_topk

EVAL = Path(__file__).resolve().parent / "eval"
VARIANTS = sorted(EVAL.glob("variants-*.jsonl"))
CATEGORIES = {"synonym", "regional", "traditional", "colloquial"}


def load_variants(paths, names):
    if (not isinstance(names, dict) or not names
            or any(not en.strip() or not isinstance(zh, str) or not zh.strip() for en, zh in names.items())):
        raise ValueError("Expected a nonempty English-to-Chinese catalog")
    ids = set()
    taken = {zh_key(value) for value in names.values()}
    variants = []
    for path in paths:
        for row in read_jsonl(path):
            if any(not isinstance(row.get(field), str) or not row[field].strip()
                   for field in ("id", "en", "zh", "category", "foil")):
                raise ValueError(f"Missing variant fields in {path}")
            key = zh_key(row["zh"])
            if (not key or row["id"] in ids or key in taken or row["en"] not in names
                    or row["foil"] not in names or row["en"] == row["foil"]
                    or row["category"] not in CATEGORIES):
                raise ValueError(f"Invalid or duplicate variant {row['id']} in {path}")
            ids.add(row["id"])
            taken.add(key)
            variants.append(row)
    if not variants:
        raise ValueError("No variant examples")
    return variants


def source_order(split, n):
    if split.shape != (n,) or not np.isin(split, (0, 1)).all():
        raise ValueError("Expected one split flag per original sprite")
    return np.concatenate([np.flatnonzero(split == flag) for flag in (0, 1)])


def rank_texts(encode, texts, images, batch, chunk):
    """Bound score memory independently of the number of queries."""
    texts = list(dict.fromkeys(texts))
    top = {}
    for start in range(0, len(texts), batch):
        queries = texts[start:start + batch]
        vectors = encode(queries)
        if vectors.shape != (len(queries), images.shape[1]):
            raise ValueError("Wrong number or dimension of query embeddings")
        rows, _ = full_index_topk(vectors, images, 20, chunk)
        top.update(zip(queries, rows))
    return top


def score(rows, expected, labels, order, foil=None):
    subjects = [labels[order[i]] for i in rows]
    return {
        "first_id": int(order[rows[0]]),
        "first_subject": subjects[0],
        "top1": int(subjects[0] == expected),
        "precision10": subjects[:10].count(expected) / 10,
        "precision20": subjects.count(expected) / 20,
        "miss20": int(expected not in subjects),
        **({"foil20": subjects.count(foil) / 20} if foil is not None else {}),
    }


def average(rows, keys):
    return {"count": len(rows), **{key: sum(row[key] for row in rows) / len(rows) for key in keys}}


def audit(encode, images, order, labels, names, variants, *, all_subjects=False, batch=128, chunk=32768):
    if len(images) < 20 or len(images) != len(order) or len(order) != len(labels):
        raise ValueError("Need at least 20 aligned images and source labels")
    counts = Counter(labels)
    required = {row[key] for row in variants for key in ("en", "foil")}
    if required - counts.keys() or (all_subjects and set(names) != counts.keys()):
        raise ValueError("Query labels do not match the source dataset")
    subjects = sorted(counts if all_subjects else {row["en"] for row in variants})
    if len({zh_key(names[key]) for key in subjects}) != len(subjects):
        raise ValueError("Resolve ambiguous Chinese labels before testing alternate names")
    queries = [text for en in subjects for text in (en, names[en])]
    queries.extend(row["zh"] for row in variants)
    top = rank_texts(encode, queries, images, batch, chunk)
    metrics = ("top1", "precision10", "precision20", "miss20")
    canonical = {
        en: {"available": counts[en], "en": score(top[en], en, labels, order),
             "zh": score(top[names[en]], en, labels, order)} for en in subjects
    }
    summary = {
        lang: average([row[lang] for row in canonical.values()], metrics)
        for lang in ("en", "zh")
    }
    details = {}
    groups = defaultdict(list)
    for row in variants:
        en = row["en"]
        ranking = top[row["zh"]]
        reference = top[names[en]]
        item = score(ranking, en, labels, order, row["foil"])
        item["canonical_foil20"] = sum(labels[order[i]] == row["foil"] for i in reference) / 20
        item["overlap20"] = len(set(ranking) & set(reference)) / 20
        item["both_top1"] = item["top1"] * canonical[en]["zh"]["top1"]
        details[row["id"]] = item
        groups["overall"].append(item)
        groups[row["category"]].append(item)
    by_group = {k: average(rows, (*metrics, "foil20", "canonical_foil20", "overlap20", "both_top1"))
                for k, rows in groups.items()}
    return {"images": len(images), "canonical": summary, "variants": by_group,
            "by_subject": canonical, "by_variant": details}


def comparison(old, new):
    """Count both improvements and regressions instead of hiding them in a mean."""
    if not old.get("inputs") or old["inputs"] != new["inputs"]:
        raise ValueError("Baseline has different labels, queries, split or image vectors")

    def transitions(before, after, metric):
        if before.keys() != after.keys():
            raise ValueError("Baseline has a different set of subjects or cases")
        cells = Counter((before[k][metric], after[k][metric]) for k in before)
        return {"gained": cells[0, 1], "lost": cells[1, 0],
                "still_correct": cells[1, 1], "still_wrong": cells[0, 0]}

    results = {}
    for lang in ("en", "zh"):
        def pick(report):
            return {key: row[lang] for key, row in report["by_subject"].items()}
        results[lang] = transitions(pick(old), pick(new), "top1")
    for metric in ("top1", "both_top1"):
        results["variant_" + metric] = transitions(old["by_variant"], new["by_variant"], metric)
    return results


def sha256(path):
    hasher = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            hasher.update(block)
    return hasher.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", type=Path, required=True)
    parser.add_argument("--precision", choices=("int8", "fp32"), default="int8")
    parser.add_argument("--split", type=Path, required=True)
    parser.add_argument("--objects", type=Path, required=True)
    parser.add_argument("--image-vectors", type=Path, required=True)
    parser.add_argument("--glossary", type=Path, default=DEFAULT_GLOSSARY)
    parser.add_argument("--variants", type=Path, nargs="+", default=VARIANTS)
    parser.add_argument("--all-subjects", action="store_true")
    parser.add_argument("--baseline", type=Path, help="Earlier audit JSON for a paired comparison")
    parser.add_argument("--query-batch", type=positive_int, default=128)
    parser.add_argument("--index-chunk", type=positive_int, default=32768)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        parser.error("The output already exists")
    from infer import OnnxEncoder

    names = read_json(args.glossary)
    variants = load_variants(args.variants, names)
    inputs = {key: sha256(getattr(args, key)) for key in ("objects", "split", "image_vectors", "glossary")}
    inputs["variants"] = hashlib.sha256(json.dumps(variants, sort_keys=True).encode()).hexdigest()
    inputs["all_subjects"] = args.all_subjects
    baseline = read_json(args.baseline) if args.baseline else None
    if baseline is not None and baseline.get("inputs") != inputs:
        parser.error("The baseline and current evaluation must use the same inputs")
    labels = read_captions(args.objects)
    order = source_order(np.load(args.split, allow_pickle=False), len(labels))
    images = load_vectors(args.image_vectors, len(labels))
    encoder = OnnxEncoder(args.bundle, args.precision)
    results = audit(encoder.encode, images, order, labels, names, variants, all_subjects=args.all_subjects,
                    batch=args.query_batch, chunk=args.index_chunk)
    results["precision"] = args.precision
    results["inputs"] = inputs
    results["encoder_sha256"] = sha256(encoder.path)
    if baseline is not None:
        results["baseline_sha256"] = sha256(args.baseline)
        results["changes"] = comparison(baseline, results)
        print(results["changes"])
    args.output.parent.mkdir(parents=True, exist_ok=True)
    write_json(args.output, results, exclusive=True)
    print(results["canonical"], results["variants"]["overall"])


if __name__ == "__main__":
    main()
