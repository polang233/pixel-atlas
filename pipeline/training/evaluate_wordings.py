"""Compare raw English and Chinese wording pairs against one fixed image bank."""

import argparse
from collections import defaultdict
from pathlib import Path

import numpy as np

from audit_subjects import EVAL, rank_texts, score, sha256, source_order
from check_phrases import check_phrases, normalize
from data import load_vectors, read_captions, read_jsonl, write_json

QUESTIONS = EVAL / "wording-pairs.jsonl"


def load_cases(path, subjects):
    cases = list(read_jsonl(path))
    ids, terms = set(), set()
    pairs = defaultdict(list)
    for row in cases:
        if any(not isinstance(row.get(k), str) or not row[k].strip()
               for k in ("id", "text", "category", "family")):
            raise ValueError("Missing question fields")
        term = normalize(row["text"])
        domain, _, lang = row["category"].rpartition("-")
        if (not domain or lang not in {"en", "zh"} or not term or term in terms
                or row["id"] in ids or row["family"] not in subjects):
            raise ValueError(f"Invalid or duplicate question {row['id']}")
        ids.add(row["id"])
        terms.add(term)
        pairs[domain, row["family"]].append(lang)
    if not pairs or any(sorted(langs) != ["en", "en", "zh", "zh"] for langs in pairs.values()):
        raise ValueError("Expected two English and two Chinese queries for every subject")
    return cases


def summarize(cases, results):
    groups = defaultdict(list)
    topics = defaultdict(list)
    for row in cases:
        item = results[row["id"]]
        domain, lang = row["category"].rsplit("-", 1)
        for key in ("overall", lang, row["category"]):
            groups[key].append(item)
        topics[domain, row["family"], lang].append(item["top1"])
    summary = {}
    for key, rows in groups.items():
        summary[key] = {"n": len(rows), "correct": sum(r["top1"] for r in rows),
                        "precision20": sum(r["precision20"] for r in rows) / len(rows)}
    summary["both_correct"] = {lang: sum(all(ok) for (_, _, tag), ok in topics.items() if lang == tag)
                               for lang in ("en", "zh")}
    summary["families"] = len(topics) // 2
    summary["all_four_correct"] = sum(
        all(ok) and all(topics[domain, family, "zh"])
        for (domain, family, lang), ok in topics.items() if lang == "en"
    )
    return summary


def paired_changes(cases, before, after):
    """Resample whole subject families so alternate phrasings stay together."""
    groups = defaultdict(list)
    for row in cases:
        groups[row["family"]].append(row["id"])
    if not groups:
        return {"n": 0, "families": 0}
    ids = [row["id"] for row in cases]
    result = {"n": len(ids), "families": len(groups)}
    for metric in ("top1", "precision20"):
        differences = {i: after[i][metric] - before[i][metric] for i in ids}
        changes = {
            "before": sum(before[i][metric] for i in ids) / len(ids),
            "after": sum(after[i][metric] for i in ids) / len(ids),
            "delta": sum(differences.values()) / len(ids),
            "gained": sum(d > 0 for d in differences.values()),
            "lost": sum(d < 0 for d in differences.values()),
        }
        if len(groups) > 1:
            sums = np.array([sum(differences[i] for i in family) for family in groups.values()])
            counts = np.array([len(family) for family in groups.values()])
            rng = np.random.default_rng(20261219)
            draws = []
            for _ in range(40):
                indices = rng.integers(len(groups), size=(125, len(groups)))
                draws.extend(sums[indices].sum(1) / counts[indices].sum(1))
            changes["delta_ci95"] = np.quantile(draws, [0.025, 0.975]).tolist()
        result[metric] = changes
    return result


def exposure_report(cases, overlap, before, after):
    """Keep the entire original panel and report unseen subsets separately."""
    if not overlap["training_rows"]:
        raise ValueError("No training texts supplied for overlap checks")
    seen = {row["id"] for row in overlap["matches"]
            if {"exact", "fragment"}.intersection(row["evidence"])}
    affected = {row["family"] for row in cases if row["id"] in seen}
    unseen = [row for row in cases if row["id"] not in seen]
    intact = [row for row in cases if row["family"] not in affected]
    return {
        "overlap": overlap,
        "unmatched_queries": paired_changes(unseen, before, after),
        "unmatched_groups": paired_changes(intact, before, after),
        "unmatched_by_category": {
            key: paired_changes([row for row in unseen if row["category"] == key], before, after)
            for key in sorted({row["category"] for row in cases})
        },
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--questions", type=Path, default=QUESTIONS)
    parser.add_argument("--train", nargs="+", type=Path, help="Text shards seen by either encoder")
    for option in ("before", "after", "split", "objects", "image-vectors", "output"):
        parser.add_argument("--" + option, type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        parser.error("The output already exists")
    from infer import OnnxEncoder

    labels = read_captions(args.objects)
    cases = load_cases(args.questions, set(labels))
    overlap = check_phrases([args.questions], args.train) if args.train else None
    images = load_vectors(args.image_vectors, len(labels))
    order = source_order(np.load(args.split, allow_pickle=False), len(labels))
    report = {"questions_sha256": sha256(args.questions), "images": len(images)}
    for key in ("before", "after"):
        encoder = OnnxEncoder(getattr(args, key))
        rankings = rank_texts(encoder.encode, [r["text"] for r in cases], images, 128, 32768)
        rows = {r["id"]: score(rankings[r["text"]], r["family"], labels, order) for r in cases}
        report[key] = {"encoder_sha256": sha256(encoder.path), "summary": summarize(cases, rows),
                       "questions": rows}
        del encoder
    for outcome, change in (("gained", 1), ("lost", -1)):
        report[outcome] = [idx for idx, r in report["after"]["questions"].items()
                           if r["top1"] - report["before"]["questions"][idx]["top1"] == change]
    rankings = report["before"]["questions"], report["after"]["questions"]
    report["paired"] = paired_changes(cases, *rankings)
    if overlap is not None:
        report["exposure"] = exposure_report(cases, overlap, *rankings)
        report["training_sha256"] = [sha256(path) for path in args.train]
    args.output.parent.mkdir(parents=True, exist_ok=True)
    write_json(args.output, report, exclusive=True)
    print(report["before"]["summary"], report["after"]["summary"])


if __name__ == "__main__":
    main()
