"""In-memory checks for exact full-gallery subject metrics."""

import json
import tempfile
import unittest
from pathlib import Path

import numpy as np

from audit_subjects import VARIANTS, audit, comparison, load_variants, source_order
from anchors import DEFAULT_GLOSSARY
from data import read_json


class SubjectAuditTest(unittest.TestCase):
    def setUp(self):
        self.labels = ["a", "b"] * 22
        self.names = {"a": "甲", "b": "乙"}
        self.variant = {"id": "v1", "category": "synonym", "en": "a", "zh": "别称", "foil": "b"}
        self.order = source_order(np.arange(44) % 2, 44)
        self.images = np.eye(2)[self.order % 2]

    def test_raw_alias_can_fail_while_canonical_succeeds(self):
        seen = []
        def encode(texts):
            seen.extend(texts)
            return np.eye(2)[[int(q == "别称") for q in texts]]

        report = audit(encode, self.images, self.order, self.labels, self.names, [self.variant],
                       batch=2, chunk=7)
        self.assertEqual(seen, ["a", "甲", "别称"])
        self.assertEqual(report["canonical"]["zh"]["precision10"], 1)
        row = report["by_variant"]["v1"]
        self.assertEqual(row["first_id"], 1)
        self.assertEqual((row["top1"], row["miss20"], row["foil20"], row["overlap20"]), (0, 1, 1, 0))
        self.assertEqual(report["variants"]["overall"]["both_top1"], 0)

    def test_agreeing_wrong_answers_are_not_counted_as_correct(self):
        report = audit(lambda q: np.eye(2)[[1] * len(q)], self.images, self.order,
                       self.labels, self.names, [self.variant], all_subjects=True)
        self.assertEqual(report["canonical"]["en"]["top1"], 0.5)
        self.assertEqual(report["variants"]["overall"]["overlap20"], 1)
        self.assertEqual(report["variants"]["overall"]["both_top1"], 0)
        self.assertEqual(report["variants"]["overall"]["canonical_foil20"], 1)

    def test_matched_comparison_exposes_flat_mean_with_changed_results(self):
        def run(which):
            result = audit(lambda q: np.eye(2)[[which] * len(q)], self.images, self.order,
                           self.labels, self.names, [self.variant], all_subjects=True)
            result["inputs"] = {"catalog": "same"}
            return result

        old, new = run(1), run(0)
        changes = comparison(old, new)
        self.assertEqual(changes["zh"], {"gained": 1, "lost": 1, "still_correct": 0, "still_wrong": 0})
        self.assertEqual(changes["variant_both_top1"]["gained"], 1)
        new["inputs"]["catalog"] = "other"
        with self.assertRaisesRegex(ValueError, "Baseline"):
            comparison(old, new)

    def test_duplicate_variant_and_bad_foil(self):
        with tempfile.TemporaryDirectory() as temp:
            file = Path(temp) / "cases.jsonl"
            for patch in ({"id": "v2", "zh": " 别 称 "}, {"zh": "甲"}, {"foil": "a"}, {"foil": "c"}):
                changed = {**self.variant, **patch}
                rows = [self.variant, changed] if "id" in patch else [changed]
                file.write_text("\n".join(json.dumps(r) for r in rows), encoding="utf-8")
                with self.assertRaisesRegex(ValueError, "Invalid or duplicate"):
                    load_variants([file], self.names)

    def test_catalog_pairs_are_unambiguous(self):
        rows = load_variants(VARIANTS, read_json(DEFAULT_GLOSSARY))
        self.assertTrue({("tomato", "番茄"), ("potato", "马铃薯")} <= {(r["en"], r["zh"]) for r in rows})


if __name__ == "__main__":
    unittest.main()
