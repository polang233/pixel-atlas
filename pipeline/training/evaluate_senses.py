"""Test whether two natural contexts for the same word retrieve different intended objects."""

import argparse
from collections import defaultdict
from pathlib import Path
import re

import numpy as np

from audit_subjects import EVAL, rank_texts, sha256, source_order
from check_phrases import normalize
from data import load_vectors, read_captions, read_jsonl, write_json


def load_pairs(paths, catalog):
    pairs = {}
    terms, queries = set(), set()
    for path in paths:
        for row in read_jsonl(path):
            key, term = row.get("id"), row.get("term")
            if not isinstance(key, str) or not re.fullmatch(r"(en|zh)-[0-9]+", key) or key in pairs:
                raise ValueError(f"Invalid or duplicate case ID in {path.name}")
            term = normalize(term) if isinstance(term, str) else ""
            language = key.split("-")[0]
            if not term or (language, term) in terms:
                raise ValueError(f"Missing or repeated term in {key}")
            terms.add((language, term))
            for side in ("a", "b"):
                case = row.get(side)
                if not isinstance(case, dict) or not isinstance(case.get("text"), str):
                    raise ValueError(f"Invalid query in {key}")
                question = normalize(case["text"])
                found = term in question if language == "zh" else re.search(
                    r"(?<!\w)" + re.escape(term) + r"(?!\w)", question
                )
                if not found or question == term or question in queries:
                    raise ValueError(f"Missing term, missing context or repeated query in {key}")
                queries.add(question)
                labels = case.get("subjects")
                if (not isinstance(labels, list) or not labels
                        or any(not isinstance(x, str) or x not in catalog for x in labels)
                        or len(labels) != len(set(labels))):
                    raise ValueError(f"Invalid target set for {key}")
            if set(row["a"]["subjects"]).intersection(row["b"]["subjects"]):
                raise ValueError(f"Overlapping target sets for {key}")
            pairs[key] = row
    if not pairs:
        raise ValueError("Expected at least one pair")
    return pairs


def evaluate(pairs, rankings, labels, order):
    records, groups = {}, defaultdict(list)
    for key, row in pairs.items():
        group = key.split("-")[0]
        result = {}
        for side, other in (("a", "b"), ("b", "a")):
            ids = order[rankings[row[side]["text"]]]
            if len(ids) != 20:
                raise ValueError("Each ranking must have 20 results")
            found = [labels[i] for i in ids]
            correct = set(row[side]["subjects"])
            opposite = set(row[other]["subjects"])
            result[side] = {
                "first_id": int(ids[0]), "first_label": found[0],
                "correct": int(found[0] in correct),
                "wrong_sense": int(found[0] in opposite),
                "hits20": sum(label in correct for label in found),
                "opposite20": sum(label in opposite for label in found),
            }
        result["both"] = result["a"]["correct"] * result["b"]["correct"]
        records[key] = result
        groups[group].append(result)
        groups["all"].append(result)
    summaries = {}
    for group, rows in groups.items():
        cases = [row[side] for row in rows for side in ("a", "b")]
        summaries[group] = {
            "pairs": len(rows),
            "both_correct": sum(row["both"] for row in rows),
            "queries": len(cases),
            "correct_first": sum(item["correct"] for item in cases),
            "opposite_first": sum(item["wrong_sense"] for item in cases),
            "precision20": sum(item["hits20"] for item in cases) / (20 * len(cases)),
            "opposite20": sum(item["opposite20"] for item in cases) / (20 * len(cases)),
        }
    return {"summary": summaries, "results": records}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--questions", type=Path, nargs="+", default=sorted(EVAL.glob("senses-*.jsonl")))
    for option in ("before", "after", "split", "objects", "image-vectors", "output"):
        parser.add_argument("--" + option, type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        parser.error("The output already exists")
    from infer import OnnxEncoder

    labels = read_captions(args.objects)
    pairs = load_pairs(args.questions, set(labels))
    texts = [pair[side]["text"] for pair in pairs.values() for side in ("a", "b")]
    images = load_vectors(args.image_vectors, len(labels))
    order = source_order(np.load(args.split, allow_pickle=False), len(labels))
    report = {"questions_sha256": [sha256(p) for p in args.questions], "images": len(images)}
    for key in ("before", "after"):
        encoder = OnnxEncoder(getattr(args, key))
        ranks = rank_texts(encoder.encode, texts, images, 128, 32768)
        report[key] = evaluate(pairs, ranks, labels, order)
        report[key]["encoder_sha256"] = sha256(encoder.path)
        print(key, report[key]["summary"])
        del encoder
    for name, change in (("gained_pairs", 1), ("lost_pairs", -1)):
        report[name] = [key for key in pairs if
                        report["after"]["results"][key]["both"] - report["before"]["results"][key]["both"] == change]
    args.output.parent.mkdir(parents=True, exist_ok=True)
    write_json(args.output, report, exclusive=True)


if __name__ == "__main__":
    main()
