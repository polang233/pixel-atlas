"""Synthetic tests for the offline phrase checker."""

import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

if __package__:
    from .check_phrases import InputError, check_phrases, normalize
else:
    from check_phrases import InputError, check_phrases, normalize


class PhraseCheckTest(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.blind = self.root / "private-blind.jsonl"
        self.train = self.root / "private-train.jsonl"

    def write_rows(self, path, *rows):
        lines = [json.dumps(row, ensure_ascii=False) for row in rows]
        path.write_text("\n".join(lines) + "\n", encoding="utf-8")
        return path

    def question(self, question_id, text, **fields):
        return {"id": question_id, "text": text, "category": "PRIVATE_CATEGORY", **fields}

    def run_cli(self, *args):
        return subprocess.run(
            [sys.executable, "-B", Path(__file__).with_name("check_phrases.py"), *args],
            capture_output=True,
            text=True,
            check=False,
        )

    def test_normalization(self):
        self.assertEqual(normalize("  ＳＴＲＡＳＳＥ—Cafe\u0301\u3000No.１２ \t"), "strasse café no 12")
        self.assertEqual(normalize("Straße / CAFÉ  No．12"), "strasse café no 12")
        self.assertEqual(normalize("C++ & C#"), "c++ c")
        self.assertEqual(normalize("月。舟"), "月 舟")

    def test_multifile_report_and_family_equivalence(self):
        self.write_rows(
            self.blind,
            self.question(1, "Ｍｏｏｎ—ＭＯＴＨ"),
            self.question("p2", "moth"),
            self.question("p3", "oo"),
            self.question("p4", "雲塔", family="SKY–TOWER"),
            self.question("p5", "雲塔"),
        )
        other_blind = self.write_rows(
            self.root / "more-blind.jsonl",
            self.question("p6", "moth", family="unused"),
            self.question("p7", "銀舟"),
            self.question("p8", "ebony gondola"),
            self.question("p9", "松燈"),
        )
        self.write_rows(self.train, {"en": "moon moth", "zh": "石銀舟門", "queries": ["松燈"]})
        other_train = self.write_rows(
            self.root / "more-train.jsonl",
            {"text": "云塔", "family": "sky tower"},
            {"text": "obsidian skiff", "family": "unused by questions"},
            {"text": "moth!", "queries": ["moth"]},
        )
        result = check_phrases(iter([self.blind, other_blind]), iter([self.train, other_train]))
        self.assertEqual(result, {
            "blind_questions": 9,
            "training_rows": 4,
            "matched_questions": 7,
            "evidence_counts": {"exact": 4, "fragment": 4, "whole_word": 4, "family": 1},
            "matches": [
                {"id": 1, "evidence": ["exact", "whole_word"]},
                {"id": "p2", "evidence": ["exact", "fragment", "whole_word"]},
                {"id": "p3", "evidence": ["fragment"]},
                {"id": "p4", "evidence": ["family"]},
                {"id": "p6", "evidence": ["exact", "fragment", "whole_word"]},
                {"id": "p7", "evidence": ["fragment"]},
                {"id": "p9", "evidence": ["exact", "whole_word"]},
            ],
        })

    def test_whole_phrase_boundaries_and_independent_fields(self):
        self.write_rows(
            self.blind,
            self.question("phrase", "blue jay"),
            self.question("cross-field", "red fox"),
            self.question("inside-words", "jay"),
            self.question("next-to-mark", "kit"),
            self.question("next-to-digit", "bot"),
        )
        self.write_rows(
            self.train,
            {"text": "blue jaybird, a blur", "en": "red", "zh": "fox"},
            {"queries": ["blue", "jaywalk", "kit\u0338", "bot²"]},
            {"text": "another (BLUE–JAY) today"},
        )
        self.assertEqual(check_phrases([self.blind], [self.train])["matches"], [
            {"id": "phrase", "evidence": ["fragment", "whole_word"]},
            {"id": "inside-words", "evidence": ["fragment", "whole_word"]},
            {"id": "next-to-mark", "evidence": ["fragment"]},
            {"id": "next-to-digit", "evidence": ["fragment"]},
        ])

    def test_suffix_and_overlapping_matches(self):
        self.write_rows(self.blind, *(
            self.question(index, phrase)
            for index, phrase in enumerate(("she", "he", "hers", "er", "his", "aba", "ab ab"))
        ))
        self.write_rows(self.train, {"text": "ushers ababa"})
        self.assertEqual(check_phrases([self.blind], [self.train])["matches"], [
            {"id": index, "evidence": ["fragment"]} for index in (0, 1, 2, 3, 5)
        ])

    def test_empty_training_file_and_no_matches(self):
        self.write_rows(self.blind, self.question(17, "chess board", family=None))
        self.write_rows(self.train)
        result = check_phrases([self.blind], [self.train])
        self.assertEqual(result["training_rows"], 0)
        self.assertEqual(result["matched_questions"], 0)
        self.assertEqual(result["evidence_counts"], dict.fromkeys(("exact", "fragment", "whole_word", "family"), 0))
        self.assertEqual(result["matches"], [])

    def test_invalid_blind_rows(self):
        self.write_rows(self.train, {"text": "cloud"})
        for row, message in (
            (self.question(True, "cloud"), "id must be"),
            (self.question(1, "!?"), "text must normalize"),
            (self.question(1, "cloud", category=""), "category must be"),
            (self.question(1, "cloud", family=["weather"]), "family must be"),
            (["PRIVATE_BODY"], "expected a JSON object"),
        ):
            with self.subTest(message=message):
                self.write_rows(self.blind, row)
                with self.assertRaisesRegex(InputError, message):
                    check_phrases([self.blind], [self.train])

        self.write_rows(self.blind, self.question(1, "cloud"))
        with self.assertRaisesRegex(InputError, "blind file 2, line 1: duplicate blind id"):
            check_phrases([self.blind, self.blind], [self.train])

    def test_invalid_training_rows(self):
        self.write_rows(self.blind, self.question("p1", "cloud"))
        for row, message in (
            ({"en": "cloud", "text": 7}, "text must be"),
            ({"queries": "cloud"}, "queries must be"),
            ({"queries": ["cloud", None]}, "queries must be"),
            ({"family": "weather"}, "expected at least one nonblank training string"),
            ({"text": "cloud", "family": "!"}, "family must be"),
        ):
            with self.subTest(row=row):
                self.write_rows(self.train, row)
                with self.assertRaisesRegex(InputError, message):
                    check_phrases([self.blind], [self.train])

    def test_cli_only_reports_allowed_data(self):
        self.write_rows(self.blind, self.question("case-01", "PRIVATE_BLIND_BODY", family="PRIVATE_FAMILY"))
        self.write_rows(self.train, {"text": "PRIVATE_TRAIN_BODY", "family": "private family"})
        extra = self.write_rows(self.root / "another-private-train.jsonl", {"en": "secret training sample"})
        result = self.run_cli("--blind", self.blind, "--train", self.train, "--train", extra)
        self.assertEqual(result.returncode, 0)
        self.assertEqual(result.stderr, "")
        self.assertEqual(json.loads(result.stdout), {
            "blind_questions": 1,
            "training_rows": 2,
            "matched_questions": 1,
            "evidence_counts": {"exact": 0, "fragment": 0, "whole_word": 0, "family": 1},
            "matches": [{"id": "case-01", "evidence": ["family"]}],
        })

    def test_cli_redacts_input_errors_and_never_reports_partial_results(self):
        self.write_rows(self.blind, self.question("p1", "cloud"))
        self.write_rows(self.train, {"text": "cloud"})
        broken = self.root / "private-broken.jsonl"
        for data in (b'\n{"text":"PRIVATE_CORPUS"\n', b'\n{"text":"\xff"}\n'):
            with self.subTest(data=data):
                broken.write_bytes(data)
                result = self.run_cli("--blind", self.blind, "--train", self.train, broken)
                self.assertEqual(result.returncode, 2)
                self.assertEqual(result.stdout, "")
                self.assertEqual(result.stderr, "training file 2, line 2: invalid UTF-8 JSON\n")

        missing = self.run_cli("--blind", self.blind, "--train", self.root / "private-missing.jsonl")
        self.assertEqual(missing.returncode, 2)
        self.assertEqual(missing.stdout, "")
        self.assertEqual(missing.stderr, "training file 1: unable to read input\n")

        invalid = self.run_cli("--blind", self.blind, "--train", self.train, "--PRIVATE_PATH")
        self.assertEqual(invalid.returncode, 2)
        self.assertEqual(invalid.stdout, "")
        self.assertEqual(invalid.stderr, "Invalid arguments. Use --help for usage.\n")


if __name__ == "__main__":
    unittest.main()
