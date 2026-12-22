"""Small offline regression tests for training order and short-query anchors."""

import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
import torch

from anchors import mine_anchors
from data import Corpus, write_json
from retrieval import caption_metrics
from train_student import schedule, train_batch


class TrainingTest(unittest.TestCase):
    def test_independent_pool_keeps_untranslated_images_in_both_rankings(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            captions = [str(i) for i in range(20)]
            write_json(root / "captions.json", captions)
            np.save(root / "split.npy", [0, 0] + [1] * 18)
            (root / "pairs.jsonl").write_text("\n".join(
                json.dumps({"id": i, "en": str(i), "zh": str(i)}) for i in [0, 2, 7, 15]
            ), encoding="utf-8")
            corpus = Corpus(root / "captions.json", root / "split.npy", [root / "pairs.jsonl"])
            dev = np.array([0, 2])
            pool = corpus.independent_pool(12, 2, 8, dev)
            self.assertEqual(pool, corpus.independent_pool(12, 2, 8, dev))
            self.assertEqual(len(pool), 12)
            self.assertTrue(set(pool).isdisjoint([0, 1, 2]))
            self.assertEqual(set(pool).intersection(corpus.translations), {7, 15})
            write_json(root / "holdout.json", pool)
            with self.assertRaises(ValueError):
                corpus.load_holdout(root / "holdout.json")
            ids = corpus.load_holdout(root / "holdout.json", translated_count=2)
            images = np.eye(20)
            encode = lambda texts: images[list(map(int, texts))]
            scores = caption_metrics(encode, corpus, ids, images, query_batch=1)
            self.assertEqual(scores["zh"]["top1"], 1.0)
            self.assertEqual(scores["en"]["top1"], 1.0)
            distractor = next(idx for idx in pool if idx not in corpus.translations)
            corpus.translations[15]["zh"] = str(distractor)
            scores = caption_metrics(encode, corpus, ids, images, query_batch=1)
            self.assertEqual(scores["zh"]["top1"], 0.5)
            self.assertEqual(scores["en"]["top1"], 1.0)

    def test_repeat_order_keeps_all_three_streams_fixed(self):
        def batches(epoch, repeat):
            return [(kind, ids.tolist()) for kind, ids in schedule(
                np.arange(9), np.arange(4), 3, 50, epoch, 8, repeat_order=repeat,
            )]

        first = batches(0, False)
        self.assertEqual(first, batches(0, True))
        self.assertEqual(first, batches(1, True))
        self.assertNotEqual(first, batches(1, False))
        for kind, count in (("bilingual", 9), ("english", 4), ("anchor", 8)):
            self.assertEqual(sorted(idx for stream, ids in first if stream == kind for idx in ids),
                             list(range(count)))

    def test_anchors_use_distinct_training_subjects_and_exclude_queries(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            labels = {f"sprite {i}": f"物{i}" for i in range(11)}
            rows = []
            for i in range(8):
                rows.append((i, f"A very pale sprite {i}, facing left", f"浅蓝的物{i}", 0))
                rows.append((i, f"A very dark pale sprite {i}", f"黯淡物{i}", 0))
                rows.append((i, f"A striped sprite {i}", f"一二三四五六七物{i}", 0))
            for i in [0, 0, *range(1, 7)]:
                rows.append((i, f"A dull sprite {i}", f"灰色物{i}", 0))
            dev = len(rows)
            rows.extend([(8, "dull sprite 8", "灰色物8", 0),
                         (9, "dull sprite 9", "灰色物9", 1),
                         (10, "sprite 10", None, 0)])
            write_json(root / "captions.json", [en for _, en, _, _ in rows])
            write_json(root / "objects.json", [f"sprite {i}" for i, _, _, _ in rows])
            write_json(root / "glossary.json", labels)
            np.save(root / "split.npy", [split for _, _, _, split in rows])
            translations = [{"id": idx, "en": en, "zh": zh, "queries": [zh]}
                            for idx, (_, en, zh, _) in enumerate(rows) if zh]
            (root / "translations.jsonl").write_text(
                "\n".join(json.dumps(row) for row in translations), encoding="utf-8",
            )
            (root / "queries.jsonl").write_text(
                '{"en":" VERY  PALE SPRITE 0 ","zh":"无关"}\n'
                '{"en":"unrelated","zh":"浅蓝 物1"}\n'
                '{"en":"sprite 2","zh":"无关"}\n', encoding="utf-8",
            )
            corpus = Corpus(root / "captions.json", root / "split.npy", [root / "translations.jsonl"])
            bilingual, english = corpus.training_ids(np.array([dev]), 1, 10)
            pairs = mine_anchors(corpus, bilingual, english, root / "objects.json",
                                 root / "glossary.json", [root / "queries.jsonl"])
            expected = {(f"sprite {i}", f"物{i}") for i in [0, 1, *range(3, 8), 10]}
            expected.update((f"very pale sprite {i}", f"浅蓝物{i}") for i in range(2, 8))
            self.assertEqual(pairs, sorted(expected))
            extra = root / "extra.jsonl"
            def with_extra():
                return mine_anchors(corpus, bilingual, english, root / "objects.json",
                                    root / "glossary.json", [root / "queries.jsonl"], [extra])
            extra.write_text('{"en":"blue slime","zh":"蓝色史莱姆"}\n' * 2, encoding="utf-8")
            self.assertEqual(with_extra(), sorted(expected | {("blue slime", "蓝色史莱姆")}))
            extra.write_text('{"en":"rare","zh":"浅蓝 物1"}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "held-out"):
                with_extra()
            corpus.captions[dev] = 'sprite 4'
            corpus.translations[dev + 1]['zh'] = '浅蓝物7'
            filtered = mine_anchors(corpus, bilingual, english, root / "objects.json",
                                    root / "glossary.json", [root / "queries.jsonl"])
            self.assertNotIn(('sprite 4', '物4'), filtered)
            self.assertNotIn(('very pale sprite 7', '浅蓝物7'), filtered)

    def test_anchor_batch_uses_both_languages_and_no_images(self):
        class Tokens(dict):
            def to(self, device):
                return self

        model = torch.nn.Linear(2, 2, bias=False)
        model.prefix = ""
        with torch.no_grad():
            model.weight.zero_()
        optimizer = torch.optim.SGD(model.parameters(), lr=0.1)
        args = SimpleNamespace(precision="fp32", mse_scale=3, weight=1)
        tokens = Tokens(input=torch.eye(2))
        with patch("train_student.tokenize", return_value=tokens) as tokenize:
            en, zh, nce = train_batch(
                model, optimizer, None, None, None, None, np.arange(2), "anchor", args,
                torch.device("cpu"), [("blue key", "蓝钥匙"), ("red key", "红钥匙")], np.eye(2),
            )
        self.assertEqual([call.args[1] for call in tokenize.call_args_list],
                         [("blue key", "red key"), ("蓝钥匙", "红钥匙")])
        self.assertEqual((en, zh, nce), (0.5, 0.5, 0.0))
        self.assertGreater(float(model.weight.detach().norm()), 0)


if __name__ == "__main__":
    unittest.main()
