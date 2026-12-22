"""Check local UTF-8 JSONL for blind-question overlap with training text.

Usage:
    python3 check_phrases.py --blind blind.jsonl --train train1.jsonl train2.jsonl

Blind rows need an opaque string or integer id, text, and category. Training
rows can supply text, en, zh, or an array of strings in queries. Set the same
optional family string on both sides to link synonyms, translations, or script
variants. Matching runs independently on each training string. Normalization
applies NFKC and case folding, turning punctuation into space and collapsing
whitespace. Symbols are preserved.

The JSON report counts distinct blind IDs per evidence type. Exact means an
equal normalized string. Fragment means a proper contiguous substring.
Whole word means the entire blind phrase occurs with no adjacent word
characters, including in exact matches. Word characters are Unicode letters,
marks, and numbers. There is no language-specific word segmentation. Only
supplied family labels establish family equivalence. IDs are public in reports.

Exit status is 0 for a completed check, including when overlap is found, and
2 for invalid arguments or input. Input diagnostics use file and line numbers.
"""

import argparse
from collections import deque
import json
from os import PathLike
import string
import sys
import unicodedata
from typing import Iterable, Union


EXACT = 1
FRAGMENT = 2
WHOLE_WORD = 4
FAMILY = 8
EVIDENCE = (
    (EXACT, "exact"),
    (FRAGMENT, "fragment"),
    (WHOLE_WORD, "whole_word"),
    (FAMILY, "family"),
)
ASCII_PUNCTUATION = str.maketrans({
    char: " " for char in string.punctuation if unicodedata.category(char).startswith("P")
})
Path = Union[str, PathLike]


class InputError(ValueError):
    """An input error with a diagnostic safe to display."""


def normalize(text: str) -> str:
    """Fold Unicode compatibility and case, and collapse punctuation and whitespace."""
    folded = unicodedata.normalize("NFKC", unicodedata.normalize("NFKC", text).casefold())
    if folded.isascii():
        separated = folded.translate(ASCII_PUNCTUATION)
    else:
        separated = "".join(
            " " if unicodedata.category(char).startswith("P") else char for char in folded
        )
    return " ".join(separated.split())


def _is_word_char(char):
    return unicodedata.category(char)[0] in "LMN"


class _PhraseIndex:
    """Aho–Corasick index with links to suffix matches."""

    def __init__(self, patterns):
        self.edges = [{}]
        self.terminals = [-1]
        self.lengths = [len(pattern) for pattern in patterns]
        for index, pattern in enumerate(patterns):
            node = 0
            for char in pattern:
                child = self.edges[node].get(char)
                if child is None:
                    child = len(self.edges)
                    self.edges[node][char] = child
                    self.edges.append({})
                    self.terminals.append(-1)
                node = child
            self.terminals[node] = index

        self.failures = [0] * len(self.edges)
        self.suffixes = [-1] * len(self.edges)
        pending = deque(self.edges[0].values())
        while pending:
            parent = pending.popleft()
            for char, child in self.edges[parent].items():
                fallback = self._advance(self.failures[parent], char)
                self.failures[child] = fallback
                self.suffixes[child] = (
                    fallback if self.terminals[fallback] != -1 else self.suffixes[fallback]
                )
                pending.append(child)

    def _advance(self, node, char):
        child = self.edges[node].get(char)
        while child is None and node:
            node = self.failures[node]
            child = self.edges[node].get(char)
        return child if child is not None else 0

    def record_matches(self, text, evidence):
        node = 0
        size = len(text)
        for end, char in enumerate(text, 1):
            node = self._advance(node, char)
            match = node if self.terminals[node] != -1 else self.suffixes[node]
            while match != -1:
                index = self.terminals[match]
                length = self.lengths[index]
                if length == size:
                    evidence[index] |= EXACT | WHOLE_WORD
                else:
                    evidence[index] |= FRAGMENT
                    if not evidence[index] & WHOLE_WORD:
                        start = end - length
                        if (start == 0 or not _is_word_char(text[start - 1])) and (
                            end == size or not _is_word_char(text[end])
                        ):
                            evidence[index] |= WHOLE_WORD
                match = self.suffixes[match]


def _read_rows(paths, kind):
    file_count = 0
    for file_count, path in enumerate(paths, 1):
        source = f"{kind} file {file_count}"
        try:
            with open(path, "rb") as handle:
                for line_number, raw in enumerate(handle, 1):
                    if not raw.strip():
                        continue
                    location = f"{source}, line {line_number}"
                    try:
                        row = json.loads(raw.decode("utf-8"))
                    except (ValueError, RecursionError):
                        raise InputError(f"{location}: invalid UTF-8 JSON") from None
                    if not isinstance(row, dict):
                        raise InputError(f"{location}: expected a JSON object")
                    yield location, row
        except InputError:
            raise
        except (OSError, ValueError, TypeError):
            raise InputError(f"{source}: unable to read input") from None
    if not file_count:
        raise InputError(f"at least one {kind} file is required")


def _family(row, location):
    value = row.get("family")
    if value is None:
        return None
    if isinstance(value, str):
        family = normalize(value)
        if family:
            return family
    raise InputError(f"{location}: family must be a nonempty string or null")


def _training_texts(row, location):
    texts = []
    for field in ("text", "en", "zh"):
        if field in row:
            if not isinstance(row[field], str):
                raise InputError(f"{location}: {field} must be a string")
            texts.append(row[field])
    queries = row.get("queries", [])
    if not isinstance(queries, list) or any(not isinstance(query, str) for query in queries):
        raise InputError(f"{location}: queries must be an array of strings")
    texts.extend(queries)
    if not any(text.strip() for text in texts):
        raise InputError(f"{location}: expected at least one nonblank training string")
    return texts


def check_phrases(blind_paths: Iterable[Path], training_paths: Iterable[Path]) -> dict:
    """Return aggregate counts and matched IDs from iterables of local file paths.

    IDs must be unique across blind files. Output follows blind input order.
    Category is required metadata and is omitted from the report. Training data
    is streamed, with memory bounded by the blind index and one training row.
    Invalid input raises InputError.
    """
    questions = {}
    patterns = {}
    unseen_families = set()
    for location, row in _read_rows(blind_paths, "blind"):
        question_id = row.get("id")
        if type(question_id) is not int and not (
            isinstance(question_id, str) and question_id.strip()
        ):
            raise InputError(f"{location}: id must be an integer or a nonblank string")
        if question_id in questions:
            raise InputError(f"{location}: duplicate blind id")
        category = row.get("category")
        if not isinstance(category, str) or not category.strip():
            raise InputError(f"{location}: category must be a nonblank string")
        value = row.get("text")
        phrase = normalize(value) if isinstance(value, str) else ""
        if not phrase:
            raise InputError(f"{location}: text must normalize to a nonempty string")
        family = _family(row, location)
        if family is not None:
            unseen_families.add(family)
        questions[question_id] = patterns.setdefault(phrase, len(patterns)), family

    if not questions:
        raise InputError("expected at least one blind question")
    index = _PhraseIndex(patterns)
    evidence = bytearray(len(patterns))
    training_rows = 0
    for location, row in _read_rows(training_paths, "training"):
        training_rows += 1
        family = _family(row, location)
        unseen_families.discard(family)
        for text in _training_texts(row, location):
            index.record_matches(normalize(text), evidence)

    counts = {label: 0 for _, label in EVIDENCE}
    matches = []
    for question_id, (pattern, family) in questions.items():
        flags = evidence[pattern]
        if family is not None and family not in unseen_families:
            flags |= FAMILY
        if flags:
            labels = []
            for bit, label in EVIDENCE:
                if flags & bit:
                    counts[label] += 1
                    labels.append(label)
            matches.append({"id": question_id, "evidence": labels})
    return {
        "blind_questions": len(questions),
        "training_rows": training_rows,
        "matched_questions": len(matches),
        "evidence_counts": counts,
        "matches": matches,
    }


class _ArgumentParser(argparse.ArgumentParser):
    def error(self, message):
        self.exit(2, "Invalid arguments. Use --help for usage.\n")


def main(argv=None) -> int:
    parser = _ArgumentParser(
        prog="check_phrases.py", description=__doc__.splitlines()[0], allow_abbrev=False
    )
    parser.add_argument(
        "--blind", required=True, action="extend", nargs="+", metavar="FILE", help="blind JSONL files"
    )
    parser.add_argument(
        "--train", required=True, action="extend", nargs="+", metavar="FILE", help="training JSONL files"
    )
    args = parser.parse_args(argv)
    try:
        report = check_phrases(args.blind, args.train)
    except InputError as error:
        print(error, file=sys.stderr)
        return 2
    json.dump(report, sys.stdout, indent=2)
    print()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
