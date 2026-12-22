"""Exercise the model release allowlist with tiny temporary test inputs."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from prepare_model import EXPECTED, FP32, INT8, ROOT, ROUND2, ROUND3, ROUND4, ROUND5, WEB, digest, package


class ModelPackageTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.web = self.root / "web"
        self.web.mkdir()
        self.out = self.root / "published"
        self.fp32 = self.root / FP32
        self.fp32.write_bytes(b"test-graph-fp32")
        for name in WEB:
            (self.web / name).write_text('{"test":true}', encoding="utf-8")
        (self.web / INT8).write_bytes(b"test-graph-int8")
        (self.web / "model.json").write_text('{"maxLength":64,"dimensions":256,"prefix":""}', encoding="utf-8")
        (self.web / "training-data.jsonl").write_text("excluded", encoding="utf-8")
        self.hashes = {INT8: digest(self.web / INT8), FP32: digest(self.fp32)}

    def test_stages_only_the_selected_files_and_matching_checksums(self):
        with patch.dict(EXPECTED, self.hashes):
            package(self.web, self.out, self.fp32)
        actual = {path.name for path in self.out.iterdir()}
        self.assertEqual(actual, {*WEB, FP32, "README.md", "NOTICE.txt", "Apache-2.0.txt", "SHA256SUMS"})
        checksums = (self.out / "SHA256SUMS").read_text(encoding="utf-8").splitlines()
        self.assertEqual(checksums, [
            f"{digest(self.out / name)}  {name}" for name in sorted(actual - {"SHA256SUMS"})
        ])
        with self.assertRaises(FileExistsError):
            package(self.web, self.out)

    def test_wrong_graph_never_leaves_a_release(self):
        with self.assertRaisesRegex(ValueError, "differs from the measured release"):
            package(self.web, self.out)
        self.assertFalse(self.out.exists())

    def test_second_round_selects_its_own_card_and_rejects_mixed_graphs(self):
        with patch.dict(ROUND2, {INT8: self.hashes[INT8]}), patch.dict(EXPECTED, {FP32: self.hashes[FP32]}):
            with self.assertRaisesRegex(ValueError, "model.fp32.onnx differs"):
                package(self.web, self.out, self.fp32)
            self.assertFalse(self.out.exists())
            package(self.web, self.out)
        self.assertEqual((self.out / "README.md").read_bytes(), (ROOT / "hf/model/ROUND2.md").read_bytes())
        self.assertFalse((self.out / FP32).exists())
        self.assertFalse((self.out / "search-results-en.svg").exists())

    def test_bad_config_rejected(self):
        with patch.dict(EXPECTED, self.hashes):
            (self.web / "model.json").write_text('{"maxLength":32}', encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Unexpected model"):
                package(self.web, self.out)
        self.assertFalse(self.out.exists())

    def test_third_round_checks_the_whole_bundle(self):
        self.assertEqual(set(ROUND3), {*WEB, FP32})
        hashes = {name: digest(self.web / name) for name in WEB}
        with patch.dict(ROUND3, hashes):
            package(self.web, self.out)
            card = (ROOT / "hf/model/ROUND3.md").read_bytes()
            examples = ROOT / "docs/figures/search-examples.png"
            staged_card = (self.out / "README.md").read_bytes()
            if not examples.is_file():
                card = b"".join(line for line in card.splitlines(keepends=True) if b"](../../docs/figures/search-examples.png)" not in line)
            self.assertEqual(staged_card, card.replace(b"../../docs/figures/", b""))
            self.assertEqual(b"](search-examples.png)" in staged_card, examples.is_file())
            self.assertEqual((self.out / examples.name).exists(), examples.is_file())
            if examples.is_file():
                self.assertEqual(digest(self.out / examples.name), digest(examples))
            self.assertIn(b"](search-results-en.svg)", (self.out / "README.md").read_bytes())
            figure = "search-results-en.svg"
            source = ROOT / "docs/figures" / figure
            self.assertEqual((self.out / figure).read_bytes(), source.read_bytes())
            self.assertFalse((self.out / "search-results-zh.svg").exists())
            sums = (self.out / "SHA256SUMS").read_text(encoding="utf-8").splitlines()
            self.assertIn(f"{digest(source)}  {figure}", sums)
            if examples.is_file():
                self.assertIn(f"{digest(examples)}  {examples.name}", sums)
            (self.web / "tokenizer.json").write_text('{"test":false}', encoding="utf-8")
            other = self.root / "bad"
            with self.assertRaisesRegex(ValueError, "tokenizer.json differs"):
                package(self.web, other)
            self.assertFalse(other.exists())

    def test_minilm_card_notice_and_assets_travel_together(self):
        self.assertEqual(set(ROUND4), {*WEB, FP32})
        hashes = {name: digest(self.web / name) for name in WEB}
        with patch.dict(ROUND4, hashes):
            package(self.web, self.out)
            self.assertFalse((self.out / "search-results-en.svg").exists())
            for name, source in (("README.md", "ROUND4.md"), ("NOTICE.txt", "NOTICE-ROUND4.txt")):
                self.assertEqual((self.out / name).read_bytes(), (ROOT / "hf/model" / source).read_bytes())
            with self.assertRaisesRegex(ValueError, "model.fp32.onnx differs"):
                package(self.web, self.root / "mixed", self.fp32)
            (self.web / "tokenizer_config.json").write_text("{}", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "tokenizer_config.json differs"):
                package(self.web, self.root / "mismatch")

    def package_with_digests(self, hashes, fp32=None):
        def measured_digest(path):
            return hashes[path.name] if path.name in hashes else digest(path)

        with patch("prepare_model.digest", side_effect=measured_digest):
            package(self.web, self.out, fp32)

    def test_fifth_round_int8_sha_selects_card_and_granite_notice(self):
        self.assertEqual(set(ROUND5), {*WEB, FP32})
        self.assertEqual(ROUND5[INT8], "1637c74bb418b66b75f281eab8958c96591820a3d265339032959f3d8252547f")
        self.package_with_digests(ROUND5)
        self.assertFalse((self.out / "search-results-en.svg").exists())
        self.assertFalse((self.out / FP32).exists())
        for name, source in (("README.md", "ROUND5.md"), ("NOTICE.txt", "NOTICE.txt")):
            self.assertEqual((self.out / name).read_bytes(), (ROOT / "hf/model" / source).read_bytes())

    def test_fifth_round_rejects_mixed_configs(self):
        # V5 shares tokenizer.json with V3 and model.json with V4.
        for name in WEB:
            if name == INT8:
                continue
            with self.subTest(name=name):
                other = ROUND4 if name == "tokenizer.json" else ROUND3
                with self.assertRaisesRegex(ValueError, f"{name} differs"):
                    self.package_with_digests({**ROUND5, name: other[name]})
                self.assertFalse(self.out.exists())

    def test_fifth_round_requires_matching_fp32_when_supplied(self):
        with self.assertRaisesRegex(ValueError, "model.fp32.onnx differs"):
            self.package_with_digests({**ROUND5, FP32: ROUND3[FP32]}, self.fp32)
        self.assertFalse(self.out.exists())
        self.package_with_digests(ROUND5, self.fp32)
        self.assertEqual((self.out / FP32).read_bytes(), self.fp32.read_bytes())
