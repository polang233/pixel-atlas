"""Build or verify a local, tile-aligned Chinese caption overlay."""

import argparse
from array import array
import json
import mmap
from pathlib import Path
import re
import tempfile

COUNT = 1_409_404
CELLS = 32
MAX_LINE = 1024 * 1024
STATUSES = ("candidate", "reviewed", "withheld")


def unique_fields(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("duplicate field")
    return obj


def parse(raw, where):
    try:
        return json.loads(raw.decode("utf-8"), object_pairs_hook=unique_fields)
    except (ValueError, RecursionError):
        raise ValueError(f"{where}: invalid UTF-8 JSON or duplicate field") from None


def valid_text(value):
    return isinstance(value, str) and not re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff]", value)


def offsets_for(data, count):
    offsets = array("Q", [0])
    for idx in range(count):
        start = offsets[-1]
        if start >= len(data):
            raise ValueError(f"missing ID {idx}")
        end = data.find(b"\n", start, start + MAX_LINE + 1)
        if end < 0:
            if len(data) - start > MAX_LINE:
                raise ValueError(f"line {idx + 1} too long")
            end = len(data)
        offsets.append(min(end + 1, len(data)))
    if offsets[-1] != len(data):
        raise ValueError("extra JSONL rows")
    return offsets


def translation(data, offsets, idx, en, stats):
    obj = parse(data[offsets[idx]:offsets[idx + 1]], f"line {idx + 1}")
    if (not isinstance(obj, dict) or obj.keys() != {"id", "en", "zh", "status"}
            or type(obj["id"]) is not int or obj["id"] != idx
            or not valid_text(obj["zh"]) or obj["status"] not in STATUSES):
        raise ValueError(f"invalid record or out-of-order ID at line {idx + 1}")
    if obj["en"] != en:
        raise ValueError(f"English mismatch at ID {idx}")
    status = obj["status"]
    zh = obj["zh"].strip()
    if status == "withheld":
        stats["withheld"] += 1
    elif not zh:
        stats["empty"] += 1
    else:
        stats[status] += 1
        return [idx, en, zh, status]
    return None


def emit(path, value, verify):
    payload = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    if verify:
        if path.is_symlink() or not path.is_file() or path.stat().st_size != len(payload) or path.read_bytes() != payload:
            raise ValueError(f"missing or inconsistent output: {path.name}")
    else:
        with path.open("xb") as target:
            target.write(payload)


def process(data, offsets, cap, output, cells, verify):
    count = len(offsets) - 1
    seen = bytearray(count)
    stats = dict.fromkeys((*STATUSES, "empty"), 0)
    names = {"manifest.json"}
    for path in cap.glob("*.json"):
        if not re.fullmatch(r"(0|[1-9][0-9]*)_(0|[1-9][0-9]*)\.json", path.name):
            raise ValueError("invalid cap filename")
        rows = parse(path.read_bytes(), path.name)
        if not isinstance(rows, list) or len(rows) != cells * cells:
            raise ValueError(f"{path.name}: invalid tile size")
        for slot, row in enumerate(rows):
            if row is None:
                continue
            if (not isinstance(row, list) or len(row) != 3
                    or type(row[0]) is not int or not 0 <= row[0] < count
                    or type(row[1]) is not int or row[1] < 0 or not valid_text(row[2])):
                raise ValueError(f"{path.name}: invalid slot {slot}")
            idx, _, en = row
            if seen[idx]:
                raise ValueError(f"duplicate cap ID {idx}")
            seen[idx] = 1
            rows[slot] = translation(data, offsets, idx, en, stats)
        emit(output / path.name, rows, verify)
        names.add(path.name)
    if 0 in seen:
        raise ValueError(f"missing cap ID {seen.index(0)}")
    manifest = dict(version=1, count=count, cells=cells, shards=len(names) - 1,
                    included=stats["candidate"] + stats["reviewed"], stats=stats)
    emit(output / "manifest.json", manifest, verify)
    if verify and names != {path.name for path in output.iterdir()}:
        raise ValueError("unexpected output files")
    return manifest


def run(source, cap, output, count=COUNT, cells=CELLS, verify=False):
    if count <= 0 or cells <= 0 or not cap.is_dir():
        raise ValueError("expected positive dimensions and a cap directory")
    if cap.resolve() in (output.resolve(), *output.resolve().parents):
        raise ValueError("output cannot be in cap")
    if not verify and (output.exists() or output.is_symlink()):
        raise ValueError("output already exists; choose a fresh directory")
    with source.open("rb") as stream, mmap.mmap(stream.fileno(), 0, access=mmap.ACCESS_READ) as data:
        offsets = offsets_for(data, count)
        if verify:
            return process(data, offsets, cap, output, cells, True)
        output.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=output.parent) as temp:
            stage = Path(temp) / "cap-zh"
            stage.mkdir()
            process(data, offsets, cap, stage, cells, False)
            manifest = process(data, offsets, cap, stage, cells, True)
            stage.rename(output)
            return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--cap", type=Path, default=Path("public/atlas/cap"))
    parser.add_argument("--output", type=Path, default=Path(".local/cap-zh"))
    parser.add_argument("--count", type=int, default=COUNT)
    parser.add_argument("--cells", type=int, default=CELLS)
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    try:
        print(json.dumps(run(**vars(args))))
    except (ValueError, OSError, OverflowError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
