"""Check bilingual source coverage and collect reproducible private review samples."""

import argparse
from collections import Counter, defaultdict
import hashlib
import heapq
import json
from pathlib import Path
import sys

from caption_qa import flags
from formats import HAN_CHAR, read_ids, read_json, read_split, unique_keys


def sample(bucket, size, idx):
    # Bottom-k stable priorities make the review sample independent of shard order.
    if size:
        key = (-int.from_bytes(hashlib.blake2b(str(idx).encode(), digest_size=8).digest(), "big"), idx)
        if len(bucket) < size:
            heapq.heappush(bucket, key)
        else:
            heapq.heappushpop(bucket, key)


def records(paths):
    for path in paths:
        with path.open(encoding="utf-8-sig") as source:
            for line, text in enumerate(source, 1):
                if not text.strip():
                    continue
                try:
                    obj = json.loads(text, object_pairs_hook=unique_keys)
                    if not isinstance(obj, dict):
                        raise ValueError("Expected a JSON object")
                    yield obj
                except ValueError as error:
                    raise ValueError(f"{path.name}:{line}: {error}") from error


def audit(captions, objects, split, held, old, new, sample_size=20):
    n = len(captions)
    if not n or len(objects) != n or len(split) != n:
        raise ValueError("Source arrays must have the same nonzero length")
    if any(not isinstance(x, str) or not x.strip() for seq in (captions, objects) for x in seq):
        raise ValueError("Expected nonempty source captions and subjects")
    seen = [None] * n
    english = set()
    reviews = defaultdict(list)
    warnings = Counter()
    by_subject = Counter()
    by_method = Counter()
    counts = Counter()
    for group, rows in (("existing", old), ("added", new)):
        for item in rows:
            idx = item.get("id")
            if type(idx) is not int or not 0 <= idx < n or item.get("en") != captions[idx]:
                raise ValueError(f"Invalid source ID or mismatched English caption at {idx!r}")
            zh = item.get("zh")
            if not isinstance(zh, str) or not HAN_CHAR.search(zh):
                raise ValueError(f"No Chinese description for ID {idx}")
            if split[idx] or idx in held:
                if group != "existing":
                    raise ValueError(f"New shard contains a reserved ID {idx}")
                counts["existing_reserved_rows"] += 1
                continue
            if seen[idx] is not None:
                if seen[idx] != zh:
                    raise ValueError(f"Conflicting Chinese translations for ID {idx}")
                counts["duplicate_rows"] += 1
                continue
            method = item.get("method", "unspecified")
            if not isinstance(method, str) or not method.strip() or len(method) > 64:
                raise ValueError(f"Invalid translation method for ID {idx}")
            seen[idx] = zh
            english.add(captions[idx])
            counts[group] += 1
            by_subject[objects[idx]] += 1
            by_method[(group, method)] += 1
            issues = set(flags(captions[idx], zh, objects[idx]))
            if issues:
                counts["flagged"] += 1
                warnings.update(issues)
            sample(reviews[group], sample_size, idx)
            for reason in issues:
                sample(reviews["check:" + reason], sample_size, idx)
    total = counts["existing"] + counts["added"]
    target = (n + 1) // 2
    all_subjects = set(objects)
    return {
        "source_images": n,
        "training_image_ids": total,
        "existing_training_ids": counts["existing"],
        "new_training_ids": counts["added"],
        "existing_reserved_rows": counts["existing_reserved_rows"],
        "duplicate_rows": counts["duplicate_rows"],
        "distinct_exact_english": len(english),
        "repeated_english_beyond_first": total - len(english),
        "half_gallery_target": target,
        "ids_needed_for_half": max(0, target - total),
        "subjects": len(all_subjects),
        "covered_subjects": len(by_subject),
        "min_ids_per_subject": min(by_subject[key] for key in all_subjects),
        "flagged_ids": counts["flagged"],
        "unflagged_ids": total - counts["flagged"],
        "flags": dict(sorted(warnings.items())),
        "by_method": [{"group": group, "method": method, "ids": count}
                      for (group, method), count in sorted(by_method.items())],
        "review_ids": {key: [idx for _, idx in sorted(values, reverse=True)]
                       for key, values in sorted(reviews.items())},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for field in ("captions", "objects", "split", "holdout"):
        parser.add_argument(f"--{field}", type=Path, required=True)
    parser.add_argument("--existing", type=Path, nargs="+", default=[])
    parser.add_argument("--translations", type=Path, nargs="+", required=True)
    parser.add_argument("--sample-size", type=int, default=20)
    args = parser.parse_args()
    if args.sample_size < 0:
        parser.error("Sample size must be nonnegative")
    try:
        captions = read_json(args.captions)
        objects = read_json(args.objects)
        if not isinstance(captions, list) or not isinstance(objects, list):
            raise ValueError("Expected JSON arrays for captions and objects")
        report = audit(captions, objects, read_split(args.split, len(captions)),
                       set(read_ids(args.holdout, len(captions))), records(args.existing),
                       records(args.translations), args.sample_size)
    except (OSError, ValueError) as error:
        parser.error(str(error))
    json.dump(report, sys.stdout, ensure_ascii=True, indent=2)
    print()


if __name__ == "__main__":
    main()
