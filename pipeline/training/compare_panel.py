"""Compare two sets of top-20 image labels from a local UTF-8 JSONL panel.

Each row needs nonblank strings for id, family and category, a list of
unique targets, and two ranked label lists (before and after). Labels match
exactly. Use public, opaque IDs and category names. Changes are after minus
before. The score weights top1, precision20 and hit20 by 0.4, 0.4 and 0.2.
"""

import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path
import random
from statistics import quantiles


DEFAULT_DRAWS = 5000
DEFAULT_SEED = 20261219
# Keep integer numerators through resampling so ties and cancellations are exact.
SCALES = {"top1": 1, "precision20": 20, "hit20": 1, "score": 50}


def _counts(labels, targets):
    top1 = int(labels[0] in targets)
    hits = sum(label in targets for label in labels)
    hit20 = int(hits > 0)
    # 50 * (0.4 * top1 + 0.4 * hits / 20 + 0.2 * hit20)
    return {"top1": top1, "precision20": hits, "hit20": hit20,
            "score": 20 * top1 + hits + 10 * hit20}


def _unique_object(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("Duplicate JSON key")
    return obj


def _reject_constant(value):
    raise ValueError("Non-finite JSON number")


def _parse(raw, line):
    try:
        text = raw.decode("utf-8-sig" if line == 1 else "utf-8")
        row = json.loads(text, object_pairs_hook=_unique_object, parse_constant=_reject_constant)
    except (ValueError, RecursionError):
        raise ValueError(f"Line {line}: invalid UTF-8 JSON or duplicate key") from None
    if not isinstance(row, dict):
        raise ValueError(f"Line {line}: expected an object")
    for key in ("id", "family", "category"):
        value = row.get(key)
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"Line {line}: expected a nonblank {key} string")
    for key in ("targets", "before", "after"):
        labels = row.get(key)
        if (not isinstance(labels, list) or not labels
                or any(not isinstance(label, str) or not label.strip() for label in labels)):
            raise ValueError(f"Line {line}: expected nonblank labels in {key}")
        if key != "targets" and len(labels) != 20:
            raise ValueError(f"Line {line}: expected 20 labels in {key}")
    return row


def _intervals(families, draws, seed):
    """Draw whole families together, weighting each sampled query equally."""
    totals = []
    for rows in families.values():
        sums = [sum(row[key] for row in rows) for key in SCALES]
        totals.append((len(rows), *sums))
    rng = random.Random(seed)
    samples = {key: [] for key in SCALES}
    for _ in range(draws):
        sample = rng.choices(totals, k=len(totals))
        count, *sums = map(sum, zip(*sample))
        for key, total in zip(SCALES, sums):
            samples[key].append(total / (count * SCALES[key]))
    for key, values in samples.items():
        # The first and last cuts are the 2.5th and 97.5th percentiles.
        cuts = quantiles(values, n=40, method="inclusive")
        yield key, [cuts[0], cuts[-1]]


def _summarize(rows, draws, seed):
    families = defaultdict(list)
    for family, before, after in rows:
        families[family].append({key: after[key] - before[key] for key in SCALES})
    result = {"n": len(rows), "families": len(families)}
    for key, scale in SCALES.items():
        diffs = [item[key] for group in families.values() for item in group]
        denominator = len(rows) * scale
        result[key] = {
            "before": sum(before[key] for _, before, _ in rows) / denominator,
            "after": sum(after[key] for _, _, after in rows) / denominator,
            "delta": sum(diffs) / denominator,
            "gained": sum(d > 0 for d in diffs),
            "lost": sum(d < 0 for d in diffs),
        }
    if len(families) > 1:
        for key, interval in _intervals(families, draws, seed):
            result[key]["delta_ci95"] = interval
    return result


def compare_panel(path, *, draws=DEFAULT_DRAWS, seed=DEFAULT_SEED):
    """Score a panel in one pass. Omit intervals for single-family groups."""
    if draws < 2:
        raise ValueError("Expected at least two bootstrap draws")
    digest = hashlib.sha256()
    rows, by_category, changes = [], defaultdict(list), {}
    with Path(path).open("rb") as source:
        for line, raw in enumerate(source, 1):
            digest.update(raw)
            row = _parse(raw, line)
            if row["id"] in changes:
                raise ValueError(f"Line {line}: duplicate id")
            targets = set(row["targets"])
            if len(targets) != len(row["targets"]):
                raise ValueError(f"Line {line}: duplicate labels in targets")
            before = _counts(row["before"], targets)
            after = _counts(row["after"], targets)
            pair = (row["family"], before, after)
            rows.append(pair)
            by_category[row["category"]].append(pair)
            changes[row["id"]] = {k: (after[k] - before[k]) / scale for k, scale in SCALES.items()}
    if not rows:
        raise ValueError("Expected at least one panel row")
    return {
        "input_sha256": digest.hexdigest(),
        "bootstrap": {"unit": "family", "draws": draws, "seed": seed},
        "overall": _summarize(rows, draws, seed),
        "by_category": {k: _summarize(v, draws, seed) for k, v in by_category.items()},
        "delta_by_id": changes,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, help="Create a new JSON file (default: stdout)")
    parser.add_argument("--draws", type=int, default=DEFAULT_DRAWS)
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    args = parser.parse_args(argv)
    try:
        report = compare_panel(args.input, draws=args.draws, seed=args.seed)
        data = json.dumps(report, indent=2, allow_nan=False)
        if args.output is None:
            print(data)
        else:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            with args.output.open("x", encoding="utf-8") as output:
                output.write(data + "\n")
    except ValueError as error:
        parser.error(str(error))
    except FileExistsError:
        parser.error("The output already exists")
    except OSError:
        parser.error("Unable to read input or write output")


if __name__ == "__main__":
    main()
