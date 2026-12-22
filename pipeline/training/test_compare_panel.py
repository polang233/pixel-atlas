"""Synthetic checks for the offline paired panel report."""

import hashlib
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

if __package__:
    from .compare_panel import compare_panel
else:
    from compare_panel import compare_panel


MISS = ["other"] * 20
FULL = ["bow"] * 20
LAST = ["other"] * 19 + ["bow tie"]


def case(key="q1", family="f1", category="en", before=MISS, after=FULL):
    return {"id": key, "family": family, "category": category,
            "targets": ["bow", "bow tie"], "before": before, "after": after}


class PanelTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "private-panel.jsonl"

    def write(self, *rows):
        self.path.write_bytes(b"\xef\xbb\xbf" + b"\r\n".join(json.dumps(r).encode() for r in rows))

    def cli(self, *args):
        script = Path(__file__).with_name("compare_panel.py")
        return subprocess.run([sys.executable, "-B", "-S", script, "--input", self.path, *args],
                              capture_output=True, text=True)

    def test_exact_labels_repeated_images_and_changes(self):
        self.write(case("a", before=FULL, after=LAST),
                   case("b", after=["bow tie", "bow", "bow"] + MISS[3:]),
                   case("c", category="zh", before=LAST, after=["Bow"] * 20))
        report = compare_panel(self.path)
        self.assertEqual(report["input_sha256"], hashlib.sha256(self.path.read_bytes()).hexdigest())
        self.assertEqual(report["delta_by_id"]["a"],
                         {"top1": -1, "precision20": -0.95, "hit20": 0, "score": -0.78})
        self.assertEqual(report["delta_by_id"]["b"]["score"], 0.66)
        self.assertEqual(report["delta_by_id"]["c"]["score"], -0.22)
        en = report["by_category"]["en"]
        self.assertEqual(en["top1"], {"before": 0.5, "after": 0.5, "delta": 0, "gained": 1, "lost": 1})
        self.assertEqual(en["precision20"], {"before": 0.5, "after": 0.1, "delta": -0.4,
                                             "gained": 1, "lost": 1})
        self.assertEqual(en["hit20"]["after"], 1)
        self.assertEqual(en["score"]["delta"], -0.06)
        self.assertEqual(report["by_category"]["zh"]["score"]["before"], 0.22)
        overall = report["overall"]
        self.assertEqual((overall["n"], overall["families"]), (3, 1))
        self.assertEqual(overall["score"]["after"], 0.88 / 3)
        self.assertEqual(overall["hit20"]["gained"], 1)
        self.assertEqual(overall["hit20"]["lost"], 1)
        self.assertNotIn("delta_ci95", overall["score"])

    def test_bootstrap_keeps_opposite_changes_in_the_same_family_together(self):
        self.write(case("a", "f1"), case("b", "f1", "zh", FULL, MISS),
                   case("c", "f2", "en", FULL, MISS), case("d", "f2", "zh"))
        report = compare_panel(self.path)
        self.assertEqual(report, compare_panel(self.path))
        self.assertEqual(report["bootstrap"], {"unit": "family", "draws": 5000, "seed": 20261219})
        for metric in ("top1", "precision20", "hit20", "score"):
            self.assertEqual(report["overall"][metric]["delta_ci95"], [0, 0])
            for group in report["by_category"].values():
                self.assertEqual(group[metric]["delta_ci95"], [-1, 1])

    def test_bootstrap_weights_queries_equally_with_unequal_families(self):
        self.write(case("a", "f1"), case("b", "f1", after=MISS), case("c", "f2", after=MISS))
        # Seed 42 draws (f2, f1) and (f1, f1), with gains of 1/3 and 2/4.
        score = compare_panel(self.path, draws=2, seed=42)["overall"]["score"]
        self.assertEqual(score["delta"], 1 / 3)
        low, high = score["delta_ci95"]
        self.assertAlmostEqual(low, 0.975 / 3 + 0.025 / 2)
        self.assertAlmostEqual(high, 0.025 / 3 + 0.975 / 2)
        with self.assertRaises(ValueError):
            compare_panel(self.path, draws=1)

    def test_reject_invalid_jsonl(self):
        valid = json.dumps(case()).encode()
        for data in (b"", b"\n", b" \t", b"[]", b"null", b"\xff", b"{", valid + b"\n\n",
                     b'{"id":"x",' + valid[1:], b'{"extra":NaN,' + valid[1:]):
            with self.subTest(data=data):
                self.path.write_bytes(data)
                with self.assertRaises(ValueError):
                    compare_panel(self.path)

    def test_reject_missing_fields_and_malformed_labels(self):
        row = case()
        for key in row:
            with self.subTest(missing=key):
                self.write({k: v for k, v in row.items() if k != key})
                with self.assertRaisesRegex(ValueError, key):
                    compare_panel(self.path)
        for key in ("id", "family", "category"):
            for value in ("  ", True, None):
                self.write({**row, key: value})
                with self.assertRaisesRegex(ValueError, key):
                    compare_panel(self.path)
        for key in ("targets", "before", "after"):
            invalid = [["bow", "bow"]] if key == "targets" else [FULL[:19], FULL + ["bow"]]
            for value in ([], "bow", [None] * 20, [" "] * 20, *invalid):
                self.write({**row, key: value})
                with self.assertRaisesRegex(ValueError, key):
                    compare_panel(self.path)

    def test_cli_limits_output_and_never_overwrites(self):
        row = {**case(family="private-family"), "query": "private-query", "text": "private-text"}
        self.write(row)
        result = self.cli()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(json.loads(result.stdout), compare_panel(self.path))
        for word in ("private", "bow", "other"):
            self.assertNotIn(word, result.stdout + result.stderr)
        output = self.path.with_suffix(".json")
        self.assertEqual(self.cli("--output", output).returncode, 0)
        self.assertEqual(self.cli("--output", output).returncode, 2)
        self.assertEqual(json.loads(output.read_text()), json.loads(result.stdout))

    def test_duplicate_id_across_categories_fails_without_partial_report(self):
        self.write(case("private-id"), case("private-id", "another", "zh"))
        result = self.cli()
        self.assertEqual(result.returncode, 2)
        self.assertEqual(result.stdout, "")
        self.assertIn("Line 2: duplicate id", result.stderr)
        self.assertNotIn("private", result.stderr)


if __name__ == "__main__":
    unittest.main()
