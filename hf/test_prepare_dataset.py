"""Exercise dataset packaging with small standard-library fixtures."""

import gzip
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from captions import DATA, STATS, verify_tiles, write_captions
from prepare_dataset import ROOT, dataset_card, finalize_package, main


class DatasetPackageTest(unittest.TestCase):
    def test_english_figure_is_staged_and_checksummed(self):
        with tempfile.TemporaryDirectory() as directory:
            out = Path(directory)
            finalize_package(out)
            card = (out / "README.md").read_text(encoding="utf-8")
            self.assertIn("](landscape.png)", card)
            self.assertIn("](search-results-en.svg)", card)
            self.assertIn("config_name: default", card)
            self.assertNotIn("config_name: captions", card)
            self.assertNotIn(DATA, card)
            self.assertNotIn(STATS, card)
            name = "search-results-en.svg"
            source = (ROOT / "docs/figures" / name).read_bytes()
            self.assertEqual((out / name).read_bytes(), source)
            self.assertFalse((out / "search-results-zh.svg").exists())
            sums = (out / "SHA256SUMS").read_text(encoding="utf-8").splitlines()
            self.assertIn(f"{hashlib.sha256(source).hexdigest()}  {name}", sums)
            screenshot = (ROOT / "docs/screenshots/en-explore.png").read_bytes()
            self.assertEqual((out / "landscape.png").read_bytes(), screenshot)
            self.assertIn(f"{hashlib.sha256(screenshot).hexdigest()}  landscape.png", sums)
            examples = ROOT / "docs/figures/search-examples.png"
            self.assertEqual("](search-examples.png)" in card, examples.is_file())
            self.assertEqual((out / examples.name).exists(), examples.is_file())
            if examples.is_file():
                self.assertEqual((out / examples.name).read_bytes(), examples.read_bytes())
                self.assertIn(f"{hashlib.sha256(examples.read_bytes()).hexdigest()}  {examples.name}", sums)


CARD = b"""---
configs:
- config_name: default
  data_files:
  - split: train
    path: data/landscape.csv.gz
# BEGIN CAPTIONS
- config_name: captions
  data_files:
  - split: train
    path: data/captions.jsonl.gz
# END CAPTIONS
---
Landscape
<!-- BEGIN CAPTIONS -->
Machine candidates in data/captions.jsonl.gz
<!-- END CAPTIONS -->
Assets
<!-- BEGIN CAPTIONS -->
See caption-stats.json
<!-- END CAPTIONS -->
"""


def line(obj):
    return (json.dumps(obj, ensure_ascii=False) + "\n").encode("utf-8")


class CaptionPackageTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.atlas = self.root / "atlas"
        (self.atlas / "cap").mkdir(parents=True)
        (self.atlas / "meta.json").write_bytes(line({"side": 2, "l2": {"cells": 2}}))
        self.tile = self.atlas / "cap/0_0.json"
        self.records = [[2, 1, "gray"], None, [0, 0, "blue"], [1, 0, "red"]]
        self.tile.write_bytes(line(self.records))
        self.english = self.index()
        self.source = self.root / "private-input.jsonl"
        self.rows = [
            dict(id=0, en="blue", zh="蓝色", status="candidate"),
            dict(id=1, en="red", zh="红色", status="needs_review"),
            dict(id=2, en="gray", zh="", status="withheld"),
        ]
        self.raw = b"".join(map(line, self.rows))
        self.source.write_bytes(self.raw)
        self.out = self.root / "out"
        (self.out / "data").mkdir(parents=True)
        for name in ("hf/dataset/README.md", "docs/screenshots/en-explore.png",
                     "docs/figures/search-results-en.svg", "public/licenses/example.txt"):
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(CARD if name.endswith(".md") else b"asset")
        root = patch("prepare_dataset.ROOT", self.root)
        root.start()
        self.addCleanup(root.stop)

    def index(self):
        return verify_tiles(self.atlas, [2, -1, 0, 1], [1, -1, 0, 0], 3, index_english=True)

    def reject(self, raw):
        self.source.write_bytes(raw)
        with self.assertRaises(ValueError):
            write_captions(self.source, self.out, self.english)
        self.assertEqual(list(self.out.iterdir()), [self.out / "data"])
        self.assertEqual(list((self.out / "data").iterdir()), [])

    def test_schema_encoding_and_id_coverage(self):
        first, second, third = map(line, self.rows)
        for change in (dict(extra="hidden"), dict(id=False), dict(id=0.0), dict(id="0"),
                       dict(en=None), dict(zh=None), dict(status="reviewed"), dict(status=[])):
            with self.subTest(change=change):
                self.reject(line({**self.rows[0], **change}) + second + third)
        for raw in (b"", b"\xef\xbb\xbf" + self.raw, first + b"\xff\n" + third,
                    first.replace(b"{", b'{"id": 0,') + second + third,
                    b"[]\n" + second + third, b"{}\n" + second + third,
                    first + third, second + first + third, first + first + third,
                    first + second, first + second + b"{", self.raw + third, self.raw + b"\n"):
            with self.subTest(raw=raw):
                self.reject(raw)

    def test_exact_english_even_when_withheld(self):
        for idx in range(3):
            rows = self.rows.copy()
            rows[idx] = dict(rows[idx], en=rows[idx]["en"] + " ")
            with self.subTest(idx=idx):
                self.reject(b"".join(map(line, rows)))

    def test_tile_coverage_and_alignment(self):
        for record in (None, [1, 1, "red"], [2, 0, "gray"], [True, 1, "gray"]):
            self.tile.write_bytes(line([record, *self.records[1:]]))
            with self.subTest(record=record), self.assertRaises(ValueError):
                self.index()
        self.tile.write_bytes(line([self.records[0], None, self.records[2], self.records[2]]))
        with self.assertRaises(ValueError):
            verify_tiles(self.atlas, [2, -1, 0, 0], [1, -1, 0, 0], 3, index_english=True)

    def test_translation_isolation_and_unsafe_text(self):
        for zh in ("", "  ", "blue", "。123", "蓝色\x00", "蓝色\n第二行",
                   "蓝色 /Users/example/private", "蓝色 /custom/data", r"蓝色 C:\temp\file",
                   r"蓝色 \\server\share", "蓝色 hf_1234567890", "蓝色 sk-proj-abcdefgh",
                   "蓝色 api key: example", "蓝色 Bearer abcdefghijkl"):
            with self.subTest(zh=zh):
                self.reject(line(dict(self.rows[0], zh=zh)) + line(self.rows[1]) + line(self.rows[2]))
        for zh in (" ", "不能发布"):
            with self.subTest(withheld=zh):
                self.reject(line(self.rows[0]) + line(self.rows[1]) + line(dict(self.rows[2], zh=zh)))
        self.records[0][2] = "/home/example/file"
        self.tile.write_bytes(line(self.records))
        self.english = self.index()
        self.reject(self.raw.replace(b"gray", b"/home/example/file"))

    def test_normal_slashes_and_supplementary_han(self):
        self.rows[0]["zh"] = "蓝色/红色"
        self.rows[1]["zh"] = "\U00020000"
        self.source.write_bytes(b"\r\n".join(line(row).rstrip() for row in self.rows))
        write_captions(self.source, self.out, self.english)
        rows = gzip.decompress((self.out / DATA).read_bytes()).splitlines()
        self.assertEqual([json.loads(r)["captionZh"] for r in rows], ["蓝色/红色", "\U00020000", None])

    def test_export_is_reproducible_and_checksummed(self):
        hashes = write_captions(self.source, self.out, self.english)
        finalize_package(self.out, hashes)
        compressed = (self.out / DATA).read_bytes()
        self.assertEqual(compressed[4:8], bytes(4))
        self.assertEqual(compressed[3] & 8, 0)  # No filename in gzip header.
        raw = gzip.decompress(compressed)
        self.assertIn("蓝色".encode(), raw)
        self.assertEqual([json.loads(row) for row in raw.decode("utf-8").splitlines()], [
            dict(datasetIndex=0, captionEn="blue", captionZh="蓝色",
                 translationMethod="machine", translationStatus="candidate"),
            dict(datasetIndex=1, captionEn="red", captionZh="红色",
                 translationMethod="machine", translationStatus="needs_review"),
            dict(datasetIndex=2, captionEn="gray", captionZh=None,
                 translationMethod=None, translationStatus="withheld"),
        ])
        self.assertEqual(json.loads((self.out / STATS).read_bytes()), dict(
            version=1, count=3, candidate=1, needs_review=1, withheld=1,
            sourceSha256=hashlib.sha256(self.raw).hexdigest(),
            gzipSha256=hashlib.sha256(compressed).hexdigest(),
        ))
        card = (self.out / "README.md").read_bytes()
        for token in (b"config_name: default", b"config_name: captions", DATA.encode(), STATS.encode()):
            self.assertIn(token, card)
        self.assertNotIn(b"CAPTIONS", card)
        self.assertFalse(list(self.out.rglob("*.jsonl")))
        sums = (self.out / "SHA256SUMS").read_text(encoding="utf-8").splitlines()
        for name in (DATA, STATS, "README.md"):
            checksum = hashlib.sha256((self.out / name).read_bytes()).hexdigest()
            self.assertIn(f"{checksum}  {name}", sums)
        other = self.root / "other"
        (other / "data").mkdir(parents=True)
        renamed = self.source.rename(self.root / "renamed.jsonl")
        finalize_package(other, write_captions(renamed, other, self.english))
        for name in (DATA, STATS, "SHA256SUMS"):
            self.assertEqual((self.out / name).read_bytes(), (other / name).read_bytes())

    def test_default_only_and_legacy_card(self):
        finalize_package(self.out)
        card = (self.out / "README.md").read_bytes()
        self.assertEqual(card, CARD.split(b"# BEGIN")[0] + b"---\nLandscape\nAssets\n")
        self.assertEqual(dataset_card(card, False), card)
        self.assertFalse((self.out / DATA).exists())
        self.assertFalse((self.out / STATS).exists())
        with self.assertRaises(ValueError):
            dataset_card(card, True)
        self.assertEqual(dataset_card(CARD.replace(b"\n", b"\r\n"), False), card.replace(b"\n", b"\r\n"))

    def test_incomplete_blocks_or_artifacts_fail_closed(self):
        for marker in (b"# BEGIN CAPTIONS", b"# END CAPTIONS", b"<!-- BEGIN CAPTIONS -->",
                       b"<!-- END CAPTIONS -->", b"data/captions.jsonl.gz"):
            for include in (True, False):
                with self.subTest(marker=marker, include=include), self.assertRaises(ValueError):
                    dataset_card(CARD.replace(marker, b"", 1), include)
        hashes = write_captions(self.source, self.out, self.english)
        with self.assertRaises(ValueError):
            finalize_package(self.out)
        stats = (self.out / STATS).read_bytes()
        (self.out / STATS).unlink()
        with self.assertRaises(ValueError):
            finalize_package(self.out, hashes)
        (self.out / STATS).write_bytes(stats)
        (self.out / DATA).write_bytes(b"truncated")
        with self.assertRaises(ValueError):
            finalize_package(self.out, hashes)

    def test_source_cannot_be_smuggled_in_as_an_asset(self):
        hashes = write_captions(self.source, self.out, self.english)
        (self.out / "renamed.txt").write_bytes(self.raw)
        with self.assertRaisesRegex(ValueError, "Raw JSONL"):
            finalize_package(self.out, hashes)

    def test_cli_without_captions(self):
        output = self.root / "release"
        with patch("sys.argv", ["prepare_dataset.py", "--out", str(output)]), \
                patch("prepare_dataset.prepare") as prepare:
            main()
        self.assertIsNone(prepare.call_args.kwargs["captions"])
        self.assertTrue(output.is_dir())

    def test_cli_discards_failed_stage(self):
        def stage(atlas, layout, destination, captions):
            self.assertEqual(captions, self.source)
            (destination / "data").mkdir()
            write_captions(captions, destination, self.english)

        self.source.write_bytes(self.raw[:-5])
        output = self.root / "release" / "dataset"
        argv = ["prepare_dataset.py", "--out", str(output), "--captions", str(self.source)]
        with patch("sys.argv", argv), patch("prepare_dataset.prepare", side_effect=stage):
            with self.assertRaises(ValueError):
                main()
        self.assertEqual(list(output.parent.iterdir()), [])
