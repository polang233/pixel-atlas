"""Validate corpus alignment and freeze the bilingual development holdout."""

import argparse
import json
from pathlib import Path

import numpy as np

DIMENSIONS = 256
HOLDOUT_SEED = 20261211
ENGLISH_SEED = 20261207


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def read_jsonl(path):
    with Path(path).open(encoding="utf-8-sig") as source:
        for line_number, line in enumerate(source, 1):
            if not line.strip():
                continue
            try:
                row = json.loads(line)
                if not isinstance(row, dict):
                    raise ValueError("expected an object")
            except ValueError as error:
                raise ValueError(f"{path}:{line_number}: {error}") from error
            yield row


def write_json(path, value, *, exclusive=False):
    with Path(path).open("x" if exclusive else "w", encoding="utf-8", newline="\n") as output:
        json.dump(value, output, ensure_ascii=False, indent=2, allow_nan=False)
        output.write("\n")


def read_captions(path):
    captions = read_json(path)
    if not isinstance(captions, list) or not captions or not all(
        isinstance(caption, str) for caption in captions
    ):
        raise ValueError("Captions must be a nonempty JSON array of strings in source ID order")
    return captions


def load_vectors(path, count=None):
    vectors = np.load(path, mmap_mode="r", allow_pickle=False)
    if (
        vectors.ndim != 2
        or vectors.shape[1] != DIMENSIONS
        or (count is not None and len(vectors) != count)
        or vectors.dtype.kind != "f"
    ):
        rows = "N" if count is None else count
        raise ValueError(f"{path}: expected floating-point vectors with shape ({rows}, {DIMENSIONS})")
    return vectors


def add_corpus_args(parser):
    parser.add_argument("--captions", type=Path, required=True)
    parser.add_argument("--split", type=Path, required=True)
    parser.add_argument("--translations", type=Path, nargs="+", required=True)


class Corpus:
    def __init__(self, captions_path, split_path, translation_paths):
        self.captions = read_captions(captions_path)
        self.split = np.load(split_path, mmap_mode="r", allow_pickle=False)
        if self.split.shape != (len(self.captions),) or not np.isin(self.split, [0, 1]).all():
            raise ValueError("Split must contain one 0 (train) or 1 (validation) per caption")
        order = np.concatenate((np.flatnonzero(self.split == 0), np.flatnonzero(self.split == 1)))
        self.image_row = np.empty(len(order), dtype=np.int64)
        self.image_row[order] = np.arange(len(order))
        self.translations = {}
        for path in translation_paths:
            for row in read_jsonl(path):
                caption_id = row.get("id")
                if (
                    type(caption_id) is not int
                    or not 0 <= caption_id < len(self.captions)
                    or row.get("en") != self.captions[caption_id]
                ):
                    raise ValueError(f"{path}: English caption does not match source ID {caption_id!r}")
                zh = row.get("zh")
                queries = row.get("queries", [])
                if not isinstance(zh, str) or not zh.strip() or not isinstance(queries, list) or any(
                    not isinstance(query, str) or not query.strip() for query in queries
                ):
                    raise ValueError(f"{path}: invalid Chinese caption or queries for ID {caption_id}")
                record = {"zh": zh, "queries": queries}
                previous = self.translations.setdefault(caption_id, record)
                if previous != record:
                    raise ValueError(f"{path}: conflicting translations for ID {caption_id}")

    @classmethod
    def from_args(cls, args):
        return cls(args.captions, args.split, args.translations)

    def make_holdout(self, size, seed, *, exclude=(), official_only=False):
        blocked = set(exclude)
        official = sorted(idx for idx in self.translations if self.split[idx] == 1 and idx not in blocked)
        rng = np.random.default_rng(seed)
        if len(official) >= size:
            return sorted(rng.choice(official, size, replace=False).tolist())
        if official_only:
            raise ValueError(f"Requested {size} independent IDs but only {len(official)} are eligible")
        train = sorted(idx for idx in self.translations if self.split[idx] == 0 and idx not in blocked)
        shortage = size - len(official)
        if shortage > len(train):
            raise ValueError(f"Requested {size} holdout IDs but only {len(official) + len(train)} are eligible")
        return sorted(official + rng.choice(train, shortage, replace=False).tolist())

    def independent_pool(self, size, translated_count, seed, dev):
        if not 1 <= translated_count <= size:
            raise ValueError("Translated query count must be between 1 and the pool size")
        translated = self.make_holdout(translated_count, seed, exclude=dev, official_only=True)
        if len(translated) == size:
            return translated
        eligible = self.split == 1
        eligible[dev] = False
        eligible[list(self.translations)] = False
        candidates = np.flatnonzero(eligible)
        if len(candidates) < size - translated_count:
            raise ValueError("Too few untranslated official validation images outside development")
        more = np.random.default_rng(seed).choice(candidates, size - translated_count, replace=False)
        return sorted(translated + more.tolist())

    def load_holdout(self, path, *, translated_count=None):
        ids = read_json(path)
        if (
            not isinstance(ids, list)
            or not ids
            or any(type(idx) is not int or not 0 <= idx < len(self.captions) for idx in ids)
            or len(ids) != len(set(ids))
        ):
            raise ValueError("Holdout must list unique source IDs")
        required = len(ids) if translated_count is None else translated_count
        if required < 1 or sum(idx in self.translations for idx in ids) != required:
            raise ValueError(f"Expected exactly {required} translated holdout IDs")
        return np.asarray(ids, dtype=np.int64)

    def training_ids(self, holdout, english_count, english_seed):
        excluded = set(holdout.tolist())
        bilingual = np.asarray(
            sorted(idx for idx in self.translations if self.split[idx] == 0 and idx not in excluded),
            dtype=np.int64,
        )
        eligible = self.split == 0
        eligible[list(self.translations)] = False
        eligible[holdout] = False
        pool = np.flatnonzero(eligible)
        if english_count > len(pool):
            raise ValueError(f"Requested {english_count} English-only IDs but only {len(pool)} are eligible")
        english = np.random.default_rng(english_seed).choice(pool, english_count, replace=False)
        return bilingual, english


def positive_int(value):
    number = int(value)
    if number < 1:
        raise argparse.ArgumentTypeError("expected a positive integer")
    return number


def nonnegative_int(value):
    number = int(value)
    if number < 0:
        raise argparse.ArgumentTypeError("expected a nonnegative integer")
    return number


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    add_corpus_args(parser)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--size", type=positive_int, default=2000)
    parser.add_argument("--seed", type=nonnegative_int, default=HOLDOUT_SEED)
    parser.add_argument("--independent-of", type=Path, help="Sample official validation outside this dev holdout")
    parser.add_argument("--translated-count", type=positive_int, help="Chinese queries in an independent pool")
    args = parser.parse_args()
    if args.translated_count and not args.independent_of:
        parser.error("--translated-count requires --independent-of")
    corpus = Corpus.from_args(args)
    if args.independent_of:
        dev = corpus.load_holdout(args.independent_of)
        ids = corpus.independent_pool(args.size, args.translated_count or args.size, args.seed, dev)
    else:
        ids = corpus.make_holdout(args.size, args.seed)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    write_json(args.output, ids, exclusive=True)
    print(f"Saved {len(ids)} frozen holdout IDs to {args.output}")


if __name__ == "__main__":
    main()
