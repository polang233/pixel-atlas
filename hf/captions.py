"""Verify the base atlas and optionally stage machine captions in original ID order."""

import gzip
import hashlib
import io
import json
import re
from pathlib import Path
from tempfile import TemporaryDirectory
from unicodedata import name


DATA = "data/captions.jsonl.gz"
STATS = "caption-stats.json"
STATUSES = ("candidate", "needs_review", "withheld")
MAX_LINE = 1024 * 1024
DIGEST_SIZE = hashlib.sha256().digest_size
HAN = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff]")
CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f\ud800-\udfff\ufeff\ufffd\u200b-\u200f\u2028-\u202e\u2066-\u2069]")
PATH = re.compile(
    r"[a-z]:[\\/]|\\\\|file://|(?<!\w)/(?!\s|$)"
    r"|/(?:users|home|private|tmp|var|etc|mnt|root|opt|volumes|usr|srv|data)/", re.IGNORECASE,
)
SECRET = re.compile(
    r"(?<![a-z0-9])(?:hf_|sk-|gh[pousr]_|github_pat_|glpat-)[a-z0-9_-]{4,}"
    r"|-----BEGIN [A-Z ]*PRIVATE KEY-----"
    r"|(?:api[_ -]?key|secret|password|token|authorization|密钥|密码)[\"']?\s*[:=：]",
    re.IGNORECASE | re.ASCII,
)
TOKEN = re.compile(
    r"(?:AKIA|ASIA)[A-Z0-9]{16}|(?i:bearer)\s+[a-zA-Z0-9._-]{12,}"
)


def digest(path):
    sha = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            sha.update(block)
    return sha.hexdigest()


def verify_tiles(atlas, old, subject_of, count, index_english=False):
    """Check the color layout once. Only the optional export needs 32 bytes per English caption."""
    meta = json.loads((atlas / "meta.json").read_text(encoding="utf-8"))
    side, size = meta["side"], meta["l2"]["cells"]
    if type(count) is not int or count <= 0 or side <= 0 or size <= 0:
        raise ValueError("Expected positive atlas dimensions and count")
    english = bytearray(count * DIGEST_SIZE) if index_english else None
    seen = bytearray(count)
    for tile in (atlas / "cap").glob("*.json"):
        if not re.fullmatch(r"(0|[1-9][0-9]*)_(0|[1-9][0-9]*)", tile.stem):
            raise ValueError("Unexpected caption tile name")
        x, y = (int(v) * size for v in tile.stem.split("_"))
        records = json.loads(tile.read_text(encoding="utf-8"))
        if not isinstance(records, list) or len(records) != size * size:
            raise ValueError("Invalid caption tile size")
        for offset, record in enumerate(records):
            if record is None:
                continue
            row, col = divmod(offset, size)
            cell = (y + row) * side + x + col
            if (not isinstance(record, list) or len(record) != 3 or type(record[0]) is not int
                    or not 0 <= record[0] < count or type(record[1]) is not int
                    or record[1] < 0 or not isinstance(record[2], str) or x + col >= side or y + row >= side
                    or old[cell] != record[0] or subject_of[cell] != record[1]):
                raise ValueError(f"Caption tile and color layout disagree at cell {cell}")
            idx, _, en = record
            if seen[idx]:
                raise ValueError(f"Duplicate atlas caption ID {idx}")
            seen[idx] = 1
            if english is not None:
                start = idx * DIGEST_SIZE
                english[start:start + DIGEST_SIZE] = hashlib.sha256(en.encode("utf-8")).digest()
    if 0 in seen:
        raise ValueError(f"Incomplete atlas caption tiles at ID {seen.index(0)}")
    return english


def unique_fields(pairs):
    obj = dict(pairs)
    if len(obj) != len(pairs):
        raise ValueError("Duplicate caption field")
    return obj


DECODER = json.JSONDecoder(object_pairs_hook=unique_fields)
ENCODER = json.JSONEncoder(ensure_ascii=False, separators=(",", ":"))


def unsafe(text):
    # Skip path and credential scans for ordinary prose without their delimiters.
    return (CONTROL.search(text) or TOKEN.search(text)
            or (("/" in text or "\\" in text) and PATH.search(text))
            or (any(c in text for c in "_-:=：") and SECRET.search(text)))


def has_han(text):
    return HAN.search(text) or any(
        name(c, "").startswith(("CJK UNIFIED IDEOGRAPH-", "CJK COMPATIBILITY IDEOGRAPH-"))
        for c in text
    )


def export_row(raw, idx, english):
    try:
        obj = DECODER.decode(raw.decode("utf-8"))
    except (ValueError, RecursionError):
        raise ValueError(f"Invalid UTF-8 JSON or duplicate field at ID {idx}") from None
    if (not isinstance(obj, dict) or obj.keys() != {"id", "en", "zh", "status"}
            or type(obj["id"]) is not int or obj["id"] != idx
            or not isinstance(obj["en"], str) or not isinstance(obj["zh"], str)
            or obj["status"] not in STATUSES):
        raise ValueError(f"Invalid caption fields or out-of-order ID at line {idx + 1}")
    en, zh, status = obj["en"], obj["zh"], obj["status"]
    if unsafe(en) or unsafe(zh):
        raise ValueError(f"Unsafe caption text at ID {idx}")
    start = idx * DIGEST_SIZE
    if hashlib.sha256(en.encode("utf-8")).digest() != english[start:start + DIGEST_SIZE]:
        raise ValueError(f"English mismatch at ID {idx}")
    if status == "withheld":
        if zh != "":
            raise ValueError(f"Withheld translation must be empty at ID {idx}")
    elif not has_han(zh):
        raise ValueError(f"Expected Chinese translation at ID {idx}")
    return dict(datasetIndex=idx, captionEn=en, captionZh=zh or None,
                translationMethod="machine" if zh else None, translationStatus=status)


def write_captions(source, destination, english):
    """Stream one bounded line at a time. Return the hashes expected at package finalization."""
    count = len(english) // DIGEST_SIZE
    stats = {"version": 1, "count": count, **dict.fromkeys(STATUSES, 0)}
    source_hash = hashlib.sha256()
    with TemporaryDirectory(dir=destination) as tmp:
        output = Path(tmp) / "captions.jsonl.gz"
        with source.open("rb") as stream, output.open("xb") as target:
            compressed = gzip.GzipFile(filename="", fileobj=target, mode="wb", compresslevel=4, mtime=0)
            with io.TextIOWrapper(compressed, encoding="utf-8", newline="\n") as writer:
                for idx in range(count):
                    raw = stream.readline(MAX_LINE + 1)
                    if not raw or len(raw) > MAX_LINE:
                        raise ValueError(f"Missing or oversized caption at ID {idx}")
                    row = export_row(raw, idx, english)
                    stats[row["translationStatus"]] += 1
                    source_hash.update(raw)
                    writer.write(ENCODER.encode(row) + "\n")
                if stream.read(1):
                    raise ValueError("Unexpected extra caption rows")
        stats.update(sourceSha256=source_hash.hexdigest(), gzipSha256=digest(output))
        payload = (ENCODER.encode(stats) + "\n").encode("utf-8")
        summary = Path(tmp) / STATS
        summary.write_bytes(payload)
        output.rename(destination / DATA)
        summary.rename(destination / STATS)
    return {DATA: stats["gzipSha256"], STATS: hashlib.sha256(payload).hexdigest()}
