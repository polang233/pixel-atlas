"""Verify the four-query evaluation protocol without loading a model."""

import json
import tempfile
import unittest
from pathlib import Path

from anchors import DEFAULT_GLOSSARY
from data import read_json
from evaluate_wordings import QUESTIONS, exposure_report, load_cases, paired_changes, summarize


class WordingTests(unittest.TestCase):
    def test_filter_text_exposure_before_paired_resampling(self):
        cases = [{"id": i, "family": family, "category": "play-en"}
                 for i, family in enumerate(("bow", "bow", "map", "ring"))]
        before = {i: {"top1": int(i == 3), "precision20": 0.25} for i in range(4)}
        after = {i: {"top1": int(i < 3), "precision20": 0.5} for i in range(4)}
        overlap = {"training_rows": 10, "matches": [
            {"id": 0, "evidence": ["fragment"]}, {"id": 2, "evidence": ["family"]},
            {"id": 3, "evidence": ["exact", "whole_word"]},
        ]}
        report = exposure_report(cases, overlap, before, after)
        self.assertEqual(report["unmatched_queries"]["n"], 2)
        self.assertEqual(report["unmatched_groups"]["n"], 1)
        self.assertNotIn("delta_ci95", report["unmatched_groups"]["top1"])
        self.assertEqual(report["unmatched_queries"]["precision20"]["delta_ci95"], [0.25, 0.25])
        self.assertEqual(paired_changes([], {}, {}), {"n": 0, "families": 0})
        changes = paired_changes(cases, before, after)
        self.assertEqual(changes["top1"]["gained"], 3)
        self.assertEqual(changes["top1"]["lost"], 1)
        self.assertEqual(changes["top1"]["delta"], 0.5)
        self.assertEqual(changes, paired_changes(cases, before, after))
        with self.assertRaises(ValueError):
            exposure_report(cases, {**overlap, "training_rows": 0}, before, after)

    def test_require_both_correct_within_language_and_across_languages(self):
        cases = load_cases(QUESTIONS, set(read_json(DEFAULT_GLOSSARY)))
        self.assertEqual(len(cases), 144)
        results = {row["id"]: {"top1": 1, "precision20": 0.5} for row in cases}
        for row in cases:
            if row["family"] == "faucet" and row["id"].endswith("en-1"):
                results[row["id"]]["top1"] = 0
        summary = summarize(cases, results)
        self.assertEqual(summary["overall"], {"n": 144, "correct": 143, "precision20": 0.5})
        self.assertEqual(summary["both_correct"], {"en": 35, "zh": 36})
        self.assertEqual(summary["all_four_correct"], 35)

    def test_invalid_question_sets(self):
        catalog = set(read_json(DEFAULT_GLOSSARY))
        rows = load_cases(QUESTIONS, catalog)
        with tempfile.TemporaryDirectory() as root:
            path = Path(root) / "cases.jsonl"
            for change in ({"text": rows[1]["text"]}, {"family": "not in catalog"}, {"category": "bad"}):
                changed = [{**rows[0], **change}, *rows[1:4]]
                path.write_text("\n".join(map(json.dumps, changed)), encoding="utf-8")
                with self.assertRaises(ValueError):
                    load_cases(path, catalog)
            path.write_text(json.dumps(rows[0]), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "two English"):
                load_cases(path, catalog)
