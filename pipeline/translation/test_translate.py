"""Run the offline CLI end to end with synthetic data."""

from contextlib import closing
import json
from pathlib import Path
import sqlite3
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest


SCRIPT = Path(__file__).with_name("translate.py")


def write_split(path, flags, *, version=1, dtype="|u1"):
    header = repr({"descr": dtype, "fortran_order": False, "shape": (len(flags),)})
    width = 2 if version == 1 else 4
    padding = (-(8 + width + len(header) + 1)) % 64
    header = (header + " " * padding + "\n").encode("ascii")
    payload = b"".join(struct.pack(">q", flag) for flag in flags) if dtype == ">i8" else bytes(flags)
    path.write_bytes(b"\x93NUMPY" + bytes((version, 0)) + len(header).to_bytes(width, "little") + header + payload)


class TranslationTest(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.work = Path(directory.name)
        self.db = self.work / "queue.sqlite"
        self.captions = ["blue slime", "wooden chest", "red key", "green slime", "gold key", "silver key"]
        self.init_args = (
            "init", "--captions", self.work / "captions.json",
            "--ids", self.work / "ids.json",
            "--holdout", self.work / "dev.json",
            "--split", self.work / "split.npy",
        )

    def write(self, name, value):
        path = self.work / name
        path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")
        return path

    def prepare(self, ids=None, holdout=(), split=None):
        self.write("captions.json", self.captions)
        self.write("ids.json", list(range(len(self.captions))) if ids is None else ids)
        self.write("dev.json", list(holdout))
        write_split(self.work / "split.npy", split if split is not None else [0] * len(self.captions))

    def command(self, *args):
        return [sys.executable, "-B", str(SCRIPT), "--db", str(self.db), *map(str, args)]

    def run_cli(self, *args, data=None, success=True):
        result = subprocess.run(
            self.command(*args), input=data, capture_output=True, encoding="utf-8", timeout=15
        )
        self.assertEqual(result.returncode, 0 if success else 2, result.stderr)
        return result.stdout if success else result.stderr

    def take(self, worker="one", size=500):
        return json.loads(self.run_cli("claim", "--worker", worker, "--size", size))

    def submit(self, packet, items, success=True):
        return self.run_cli(
            "import", "--worker", packet["worker"], "--claim", packet["claim"],
            data=json.dumps({"items": items}, ensure_ascii=False), success=success,
        )

    @staticmethod
    def translated(idx, **fields):
        return {"id": idx, "zh": "蓝色史莱姆", "queries": ["史莱姆", "蓝色怪物"], **fields}

    def test_init_exclusions_glossary_and_resume(self):
        self.captions[5] = "BLUE SLIME and chestnut"
        self.prepare(ids=[5, 4, 3, 2, 1, 0], holdout=[2], split=[0, 0, 0, 0, 1, 0])
        legacy = self.work / "legacy.jsonl"
        legacy.write_text(
            '{"id":1,"en":"wooden chest","zh":"木制宝箱"}\n'
            '{"id":1,"en":"wooden chest","zh":"木制宝箱","queries":[]}\n',
            encoding="utf-8",
        )
        glossary = self.work / "glossary.tsv"
        glossary.write_text(
            "en\tzh\tcount\nslime\t史莱姆\t8\nblue slime\t蓝色史莱姆\t4\n"
            "chest\t宝箱\t3\nslime and\t史莱姆和\t1\n", encoding="utf-8"
        )
        write_split(self.work / "split.npy", [0, 0, 0, 0, 1, 0], version=2, dtype=">i8")
        result = json.loads(self.run_cli(*self.init_args, "--existing", legacy, "--glossary", glossary))
        self.assertEqual(result, {
            "selected": 6, "excluded_validation_or_holdout": 2, "already_translated": 1, "queued": 3,
        })
        self.assertIn("already initialized", self.run_cli(*self.init_args, success=False))
        packet = self.take(size=1)
        self.assertEqual(packet["items"], [{"id": 5, "en": self.captions[5]}])
        self.assertEqual(packet["glossary"], {"slime": "史莱姆", "blue slime": "蓝色史莱姆", "slime and": "史莱姆和"})
        self.assertEqual(self.take(size=2), packet)
        other = self.take("two")
        self.assertEqual([item["id"] for item in other["items"]], [3, 0])
        self.assertIsNone(self.take("three")["claim"])

        response = self.write("response.json", {"items": [self.translated(5, en=self.captions[5])]})
        result = json.loads(self.run_cli(
            "import", "--worker", "one", "--claim", packet["claim"], "--input", response
        ))
        self.assertEqual(result["progress"]["accepted_by_worker"], {"one": 1})
        self.submit(other, [self.translated(3), self.translated(0)])
        exported = [json.loads(line) for line in self.run_cli("export").splitlines()]
        self.assertEqual(exported, [
            self.translated(idx, en=self.captions[idx]) for idx in (0, 3, 5)
        ])

    def test_bad_items_are_retried_without_repeating_accepted_items(self):
        self.prepare()
        self.run_cli(*self.init_args)
        packet = self.take()
        self.assertIn("items", self.run_cli(
            "import", "--worker", "one", "--claim", packet["claim"], data="{}", success=False,
        ))
        self.assertEqual(self.take(), packet)
        result = json.loads(self.submit(packet, [
            self.translated(0, zh="史莱姆 blue 与 X12"),
            self.translated(1, en="wrong caption"),
            self.translated(2, zh="新增英文 unknown"),
            self.translated(3, queries=["查询词", "查询词"]),
            self.translated(4), self.translated(4),
            self.translated(True), self.translated(99), None,
        ]))
        self.assertEqual(result["accepted"], 1)
        self.assertEqual(len(result["unexpected"]), 3)
        self.assertEqual([item["id"] for item in result["rejected"]], [1, 2, 3, 4, 5])
        self.assertEqual(result["progress"]["retry"], 5)
        self.assertIn("closed", self.submit(packet, [], success=False))

        retry = self.take()
        self.assertEqual(retry["attempt"], 2)
        self.assertEqual([item["id"] for item in retry["items"]], [1, 2, 3, 4, 5])
        result = json.loads(self.submit(retry, [
            self.translated(1, zh=" "), self.translated(2, queries=["A宝箱", "红色钥匙"]),
            self.translated(3), self.translated(4), self.translated(5),
        ]))
        self.assertEqual(result["accepted"], 4)
        last = self.take()
        self.assertEqual(last["attempt"], 3)
        self.assertEqual([item["id"] for item in last["items"]], [1])
        result = json.loads(self.submit(last, [self.translated(1, queries=["木", "木制箱"])]))
        self.assertTrue(result["rejected"][0]["failed"])
        self.assertEqual(self.take()["items"], [])
        progress = json.loads(self.run_cli("status", "--failed"))
        self.assertEqual((progress["accepted"], progress["failed"], progress["total"]), (5, 1, 6))
        self.assertEqual(progress["failures"][0]["id"], 1)

    def test_concurrent_claims_stay_inside_batch_and_release_invalidates_token(self):
        self.captions = ["wooden chest"] * 503
        self.prepare()
        self.run_cli(*self.init_args)
        processes = [
            subprocess.Popen(
                self.command("claim", "--worker", worker, "--size", 300),
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, encoding="utf-8",
            )
            for worker in ("one", "two")
        ]
        packets = []
        for process in processes:
            out, err = process.communicate(timeout=15)
            self.assertEqual(process.returncode, 0, err)
            packets.append(json.loads(out))
        self.assertEqual(sorted(len(packet["items"]) for packet in packets), [200, 300])
        self.assertEqual({packet["batch"] for packet in packets}, {1})
        self.assertEqual(sorted(item["id"] for packet in packets for item in packet["items"]), list(range(500)))
        tail = self.take("three")
        self.assertEqual(tail["batch"], 2)
        self.assertEqual([item["id"] for item in tail["items"]], [500, 501, 502])

        release = ["release", "--worker", "three", "--claim", tail["claim"]]
        self.assertIn("owned", self.run_cli("release", "--worker", "one", "--claim", tail["claim"], success=False))
        self.run_cli(*release)
        recovered = self.take("three")
        self.assertEqual(recovered["items"], tail["items"])
        self.assertEqual(recovered["attempt"], 1)
        self.assertNotEqual(recovered["claim"], tail["claim"])
        self.assertIn("closed", self.submit(tail, [self.translated(500)], success=False))

    def test_invalid_manifests_and_conflicting_existing_rows_leave_no_queue(self):
        self.prepare(ids=[0, 0])
        self.assertIn("unique source IDs", self.run_cli(*self.init_args, success=False))
        self.prepare()
        write_split(self.work / "split.npy", [0, 1, 0, 0, 2, 0])
        self.assertIn("must be 0 or 1", self.run_cli(*self.init_args, success=False))
        self.prepare()
        legacy = self.work / "legacy.jsonl"
        rows = [self.translated(0, en="blue slime"), self.translated(0, en="blue slime", zh="蓝怪物")]
        legacy.write_text("\n".join(map(json.dumps, rows)), encoding="utf-8")
        self.assertIn("conflicting translations", self.run_cli(*self.init_args, "--existing", legacy, success=False))
        self.assertIn("initialized", self.run_cli("status", success=False))
        self.assertEqual(json.loads(self.run_cli(*self.init_args))["queued"], 6)

    def test_failed_write_rolls_back_entire_import(self):
        self.prepare()
        self.run_cli(*self.init_args)
        packet = self.take(size=2)
        with closing(sqlite3.connect(self.db)) as db, db:
            db.execute("""CREATE TRIGGER broken_write BEFORE UPDATE OF zh ON jobs
                          WHEN NEW.id = 1 BEGIN SELECT RAISE(ABORT, 'test write failure'); END""")
        items = [self.translated(0), self.translated(1)]
        self.assertIn("test write failure", self.submit(packet, items, success=False))
        self.assertEqual(self.take(), packet)
        self.assertEqual(self.run_cli("export"), "")
        with closing(sqlite3.connect(self.db)) as db, db:
            db.execute("DROP TRIGGER broken_write")
        self.assertEqual(json.loads(self.submit(packet, items))["accepted"], 2)


if __name__ == "__main__":
    unittest.main()
