"""Synthetic fixtures only. Run with unittest discovery from the repository root."""

import json
from pathlib import Path
import tempfile
import unittest

from build_zh import run


class CaptionTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.cap = root / "cap"
        self.cap.mkdir()
        self.source = root / "input.jsonl"
        self.output = root / "cap-zh"
        self.rows = [
            dict(id=0, en="blue", zh=" 蓝 ", status="candidate"),
            dict(id=1, en="red", zh="红", status="reviewed"),
            dict(id=2, en="gray", zh="omit", status="withheld"),
            dict(id=3, en="green", zh=" \t", status="reviewed"),
        ]
        self.write_rows(self.rows)
        self.tile = self.cap / "1_0.json"
        self.tile.write_text('[[2,1,"gray"],null,[0,0,"blue"],null]', encoding="utf-8")
        (self.cap / "0_0.json").write_text('[null,[3,1,"green"],null,[1,0,"red"]]', encoding="utf-8")

    def write_rows(self, rows):
        self.source.write_bytes(b"\r\n".join(json.dumps(row, ensure_ascii=False).encode() for row in rows))

    def build(self, verify=False):
        return run(self.source, self.cap, self.output, count=4, cells=2, verify=verify)

    def reject(self):
        with self.assertRaises(ValueError):
            self.build()
        self.assertFalse(self.output.exists())

    def test_round_trip(self):
        originals = {p: p.read_bytes() for p in (*self.cap.iterdir(), self.source)}
        manifest = self.build()
        self.assertEqual(manifest, self.build(True))
        self.assertEqual(manifest["stats"], dict(candidate=1, reviewed=1, withheld=1, empty=1))
        self.assertEqual((manifest["included"], manifest["shards"]), (2, 2))
        self.assertEqual(json.loads((self.output / "1_0.json").read_bytes()),
                         [None, None, [0, "blue", "蓝", "candidate"], None])
        self.assertEqual(json.loads((self.output / "0_0.json").read_bytes()),
                         [None, None, None, [1, "red", "红", "reviewed"]])
        with self.assertRaises(ValueError):
            self.build()
        for path, original in originals.items():
            self.assertEqual(path.read_bytes(), original)

    def test_invalid_input(self):
        for change in (dict(id=False), dict(id=1), dict(id=0.0), dict(en="blue "),
                       dict(zh=None), dict(status="other"), dict(extra=1)):
            with self.subTest(change=change):
                self.write_rows([self.rows[0] | change, *self.rows[1:]])
                self.reject()
        for rows in (self.rows[:-1], self.rows * 2, self.rows[::-1],
                     [*self.rows[:2], self.rows[2] | dict(en="wrong"), self.rows[3]]):
            self.write_rows(rows)
            self.reject()
        self.write_rows(self.rows)
        raw = self.source.read_bytes()
        for bad in (b"\n" + raw, b"\xff" + raw, raw.replace(b'{"id"', b'{"id":0,"id"', 1)):
            self.source.write_bytes(bad)
            self.reject()

    def test_invalid_cap(self):
        for row in (None, [1, 0, "red"], [4, 0, "blue"], [False, 0, "blue"],
                    [0, -1, "blue"], [0, 0, None], [0, 0, "blue", "extra"]):
            self.tile.write_bytes(json.dumps([[2, 1, "gray"], None, row, None]).encode())
            self.reject()
        self.tile.write_bytes(b"[]")
        self.reject()

    def test_verify_all_files(self):
        self.build()
        for path in self.output.iterdir():
            original = path.read_bytes()
            path.write_bytes(original + b" ")
            with self.assertRaises(ValueError):
                self.build(True)
            path.write_bytes(original)
        (self.output / "extra.json").touch()
        with self.assertRaises(ValueError):
            self.build(True)


if __name__ == "__main__":
    unittest.main()
