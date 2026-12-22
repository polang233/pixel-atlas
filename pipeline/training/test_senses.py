"""Small regression tests for context-dependent search on a fixed gallery."""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

import numpy as np

from anchors import DEFAULT_GLOSSARY
from audit_subjects import EVAL
from data import read_json
from evaluate_senses import evaluate, load_pairs


class SenseTests(unittest.TestCase):
    def setUp(self):
        self.pair = {
            "id": "en-001", "term": "bat",
            "a": {"text": "bat in flight", "subjects": ["cave bat", "fruit bat"]},
            "b": {"text": "bat for hitting a home run", "subjects": ["baseball bat"]},
        }
        self.catalog = {"cave bat", "fruit bat", "baseball bat"}

    def test_two_valid_senses_and_vector_to_source_row_order(self):
        labels = ["baseball bat"] * 20 + ["fruit bat"] * 20 + ["other"] * 20
        order = np.r_[20:40, 0:20, 40:60]
        keys = {self.pair["id"]: self.pair}
        ranks = {self.pair["a"]["text"]: np.arange(20), self.pair["b"]["text"]: np.arange(20, 40)}
        result = evaluate(keys, ranks, labels, order)
        self.assertEqual(result["results"]["en-001"]["a"]["first_id"], 20)
        self.assertEqual(result["summary"]["en"]["both_correct"], 1)
        self.assertEqual(result["summary"]["all"]["precision20"], 1)
        ranks[self.pair["b"]["text"]] = np.r_[0:5, 40:55]
        result = evaluate(keys, ranks, labels, order)
        self.assertEqual(result["summary"]["all"]["both_correct"], 0)
        self.assertEqual(result["summary"]["all"]["opposite_first"], 1)
        self.assertEqual(result["summary"]["all"]["opposite20"], 0.125)

    def test_rejects_substrings_collisions_and_unscorable_pairs(self):
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "demo.jsonl"
            for patch in ({"text": "batter for a cake"}, {"text": "bat"}, {"subjects": ["fruit bat"]},
                          {"subjects": []}, {"subjects": ["unknown"]}):
                row = {**self.pair, "b": {**self.pair["b"], **patch}}
                path.write_text(json.dumps(row), encoding="utf-8")
                with self.assertRaises(ValueError):
                    load_pairs([path], self.catalog)

    def test_public_set(self):
        pairs = load_pairs(sorted(EVAL.glob("senses-*.jsonl")), set(read_json(DEFAULT_GLOSSARY)))
        self.assertEqual({key.split("-")[0] for key in pairs}, {"zh", "en"})
