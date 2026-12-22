"""Small, offline audit checks with no model or dataset dependency."""

import unittest
from unittest.mock import patch

from audit_captions import audit


class CoverageTest(unittest.TestCase):
    def setUp(self):
        self.source = ["red box", "red box", "blue key", "apple", "brown bear"]
        self.rows = [{"id": i, "en": en, "zh": zh} for i, (en, zh) in enumerate(zip(
            self.source, ["红盒子", "红盒子", "蓝钥匙", "苹果", "棕熊"]
        ))]

    def check(self, old, new):
        return audit(self.source, ["box", "box", "key", "apple", "bear"], [0, 0, 0, 1, 0], {4}, old, new)

    @patch("audit_captions.flags", return_value=["needs_review"])
    def test_separates_ids_texts_and_reservations(self, _):
        old = [self.rows[i] for i in (0, 3, 4)]
        new = [self.rows[i] for i in (1, 0, 2, 2)]
        report = self.check(old, new)
        self.assertEqual(self.check(old, reversed(new)), report)
        self.assertEqual(report["training_image_ids"], 3)
        self.assertEqual(report["existing_training_ids"], 1)
        self.assertEqual(report["new_training_ids"], 2)
        self.assertEqual(report["existing_reserved_rows"], 2)
        self.assertEqual(report["duplicate_rows"], 2)
        self.assertEqual(report["distinct_exact_english"], 2)
        self.assertEqual(report["ids_needed_for_half"], 0)
        self.assertEqual(report["unflagged_ids"], 0)
        self.assertEqual(report["flags"], {"needs_review": 3})
        self.assertEqual(sorted(report["review_ids"]["check:needs_review"]), [0, 1, 2])

    def test_rejects_invalid_rows(self):
        item = self.rows[0]
        for change in [{"id": False}, {"id": -1}, {"en": "other"}, {"zh": "untranslated"}, {"zh": "红色箱"}]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.check([item], [{**item, **change}])
        for idx in (3, 4):
            with self.assertRaisesRegex(ValueError, "reserved"):
                self.check([], [self.rows[idx]])
