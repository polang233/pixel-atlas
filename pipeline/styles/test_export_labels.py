"""Exercise the style export against a miniature on-disk search index."""

from hashlib import sha256
import json
from pathlib import Path
import struct
import tempfile
import unittest

import numpy as np
from PIL import Image

from export_labels import DIMENSION, export


class ExportTest(unittest.TestCase):
    def setUp(self):
        scratch = Path(".local/semantic")
        scratch.mkdir(parents=True, exist_ok=True)
        temporary = tempfile.TemporaryDirectory(dir=scratch)
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        self.index = self.root / "search"
        self.generation = self.index / "fixture"
        (self.generation / "shards").mkdir(parents=True)
        self.atlas = self.root / "atlas"
        (self.atlas / "l2").mkdir(parents=True)
        (self.atlas / "cap").mkdir()
        self.layout = self.root / "layout.npz"
        self.output = self.root / "styles"
        self.report = self.root / "review.html"

        self.grid = np.r_[-np.ones(25, dtype=int), np.arange(199, -1, -1)].reshape(15, 15)
        np.savez(self.layout, grid=self.grid)
        self.write_json(self.index / "manifest.json", {
            "version": 1, "generation": "fixture", "dimension": DIMENSION,
            "count": 200, "cellCount": self.grid.size, "subjects": ["subject & one", "subject two"],
            "sizes": [100, 0, 100],
        })
        self.write_json(self.generation / "words.json", {
            "words": ["word"], "styles": {"second": 2, "first": 1},
        })
        words = np.zeros((3, DIMENSION), dtype=np.int8)
        words[0, 0] = -1
        words[1, 0] = 2
        words[2, 1] = 3
        words.tofile(self.generation / "words.bin")
        images = np.zeros((200, DIMENSION), dtype=np.int8)
        images[:, :2] = [-1, -1]
        images[[3, 9], :2] = [2, 1]
        images[172, :2] = [1, 0]
        images[44, :2] = [0, 1]
        for shard, ids in ((0, np.arange(1, 200, 2)), (2, np.arange(0, 200, 2))):
            rows = images[ids]
            payload = (
                (224 - ids).astype("<u4").tobytes()
                + (ids % 2).astype("<u4").tobytes()
                + (1 / np.linalg.norm(rows, axis=1)).astype("<f4").tobytes()
                + rows.tobytes()
            )
            (self.generation / "shards" / f"{shard}.bin").write_bytes(payload)

        self.write_json(self.atlas / "meta.json", {"side": 15, "count": 200, "l2": {"cells": 16, "px": 16}})
        captions = [None] * 256
        for y, row in enumerate(self.grid):
            for x, sprite_id in enumerate(row):
                if sprite_id >= 0:
                    captions[y * 16 + x] = [int(sprite_id), int(sprite_id % 2), "caption"]
        self.write_json(self.atlas / "cap" / "0_0.json", captions)
        Image.new("RGBA", (256, 256), (50, 60, 70, 255)).save(
            self.atlas / "l2" / "0_0.webp", lossless=True,
        )

    @staticmethod
    def write_json(path, value):
        path.write_text(json.dumps(value), encoding="utf-8")

    def run_export(self):
        export(self.index, self.layout, self.atlas, self.output, self.report, self.root, 1)

    def test_original_id_bit_order_multilabel_and_ties(self):
        self.run_export()
        data = (self.output / "labels.bin").read_bytes()
        masks = struct.unpack("<200I", data)
        self.assertEqual({i: mask for i, mask in enumerate(masks) if mask}, {3: 3, 44: 2, 172: 1})
        metadata = json.loads((self.output / "metadata.json").read_text(encoding="utf-8"))
        self.assertEqual(metadata["styles"], ["first", "second"])
        self.assertEqual(metadata["count"], 200)
        self.assertEqual(metadata["labelCardinality"], [197, 2, 1])
        self.assertEqual(metadata["labelsSha256"], sha256(data).hexdigest())
        for stats in metadata["perStyle"].values():
            self.assertEqual(stats["candidateCount"], 2)
            self.assertEqual(stats["cutoffScore"], stats["highestExcludedScore"])
            self.assertEqual(stats["cutoffTieCount"], 2)
        report = self.report.read_text(encoding="utf-8")
        self.assertEqual(report.count('src="data:image/png;base64,'), 6)
        self.assertEqual(report.count("Just outside the cutoff"), 2)
        self.assertIn("subject &amp; one", report)

    def test_duplicate_shard_row_prevents_export(self):
        shard = self.generation / "shards" / "0.bin"
        data = bytearray(shard.read_bytes())
        data[:4] = data[4:8]
        shard.write_bytes(data)
        with self.assertRaisesRegex(ValueError, "duplicate original ID"):
            self.run_export()
        self.assertFalse(self.output.exists())
        self.assertFalse(self.report.exists())

    def test_mismatched_review_atlas_prevents_export(self):
        path = self.atlas / "cap" / "0_0.json"
        captions = json.loads(path.read_text(encoding="utf-8"))
        y, x = divmod(224 - 172, 15)
        captions[y * 16 + x][0] = 100
        self.write_json(path, captions)
        with self.assertRaisesRegex(ValueError, "Atlas caption does not match"):
            self.run_export()
        self.assertFalse(self.output.exists())


if __name__ == "__main__":
    unittest.main()
