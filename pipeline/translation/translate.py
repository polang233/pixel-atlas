"""Prepare, claim, validate and export local Pixel Atlas translations."""

import argparse
from collections import defaultdict
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import sys

from formats import (
    existing_ids,
    matching_glossary,
    read_glossary,
    read_ids,
    read_json,
    read_split,
    translation_error,
    unique_keys,
)

BATCH_SIZE = 500
MAX_ATTEMPTS = 3
SCHEMA = (
    "CREATE TABLE glossary (en TEXT PRIMARY KEY, zh TEXT NOT NULL)",
    """CREATE TABLE claims (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        worker TEXT NOT NULL UNIQUE
    )""",
    """CREATE TABLE jobs (
        position INTEGER PRIMARY KEY,
        id INTEGER NOT NULL UNIQUE,
        en TEXT NOT NULL,
        claim_id INTEGER REFERENCES claims (id),
        attempts INTEGER NOT NULL DEFAULT 0,
        error TEXT,
        zh TEXT,
        queries TEXT,
        accepted_by TEXT
    )""",
    "CREATE INDEX jobs_claim ON jobs (claim_id)",
    """CREATE INDEX jobs_ready ON jobs (attempts DESC, position)
       WHERE claim_id IS NULL AND zh IS NULL""",
)


def encode(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def initialize(db, args):
    captions = read_json(args.captions)
    if not isinstance(captions, list) or not captions or not all(
        isinstance(caption, str) for caption in captions
    ):
        raise ValueError("Expected a nonempty JSON array of English captions")
    size = len(captions)
    selected = read_ids(args.ids, size)
    split = read_split(args.split, size)
    holdout = set(read_ids(args.holdout, size))
    existing = existing_ids(args.existing, captions)
    terms = read_glossary(args.glossary)
    eligible = [idx for idx in selected if not split[idx] and idx not in holdout]
    pending = [idx for idx in eligible if idx not in existing]

    for statement in SCHEMA:
        db.execute(statement)
    db.executemany("INSERT INTO glossary VALUES (?, ?)", terms.items())
    db.executemany(
        "INSERT INTO jobs (position, id, en) VALUES (?, ?, ?)",
        ((position, idx, captions[idx]) for position, idx in enumerate(pending)),
    )
    db.execute("PRAGMA user_version = 1")
    return {
        "selected": len(selected),
        "excluded_validation_or_holdout": len(selected) - len(eligible),
        "already_translated": len(eligible) - len(pending),
        "queued": len(pending),
    }


def claim(db, args):
    active = db.execute("SELECT id FROM claims WHERE worker = ?", (args.worker,)).fetchone()
    if active:
        claim_id = active["id"]
    else:
        first = db.execute(
            """SELECT position, attempts FROM jobs
               WHERE claim_id IS NULL AND zh IS NULL AND attempts < ?
               ORDER BY attempts DESC, position LIMIT 1""",
            (MAX_ATTEMPTS,),
        ).fetchone()
        if first is None:
            return {"worker": args.worker, "claim": None, "items": [], "glossary": {}}
        start = first["position"] // BATCH_SIZE * BATCH_SIZE
        claim_id = db.execute("INSERT INTO claims (worker) VALUES (?)", (args.worker,)).lastrowid
        db.execute(
            """UPDATE jobs SET claim_id = ? WHERE position IN (
                   SELECT position FROM jobs
                   WHERE claim_id IS NULL AND zh IS NULL AND attempts = ?
                     AND position >= ? AND position < ?
                   ORDER BY position LIMIT ?
               )""",
            (claim_id, first["attempts"], start, start + BATCH_SIZE, args.size),
        )
    rows = db.execute(
        "SELECT id, en, position, attempts FROM jobs WHERE claim_id = ? ORDER BY position",
        (claim_id,),
    ).fetchall()
    items = [{"id": row["id"], "en": row["en"]} for row in rows]
    terms = db.execute("SELECT en, zh FROM glossary ORDER BY en")
    return {
        "worker": args.worker,
        "claim": claim_id,
        "batch": rows[0]["position"] // BATCH_SIZE + 1,
        "attempt": rows[0]["attempts"] + 1,
        "items": items,
        "glossary": matching_glossary(terms, items),
    }


def check_claim(db, args):
    if db.execute(
        "SELECT 1 FROM claims WHERE id = ? AND worker = ?", (args.claim, args.worker)
    ).fetchone() is None:
        raise ValueError("Claim is closed, unknown, or owned by another worker")


def close_claim(db, claim_id):
    db.execute("UPDATE jobs SET claim_id = NULL WHERE claim_id = ?", (claim_id,))
    db.execute("DELETE FROM claims WHERE id = ?", (claim_id,))


def import_results(db, args):
    check_claim(db, args)
    rows = db.execute(
        "SELECT id, en, attempts FROM jobs WHERE claim_id = ? ORDER BY position", (args.claim,)
    ).fetchall()
    expected = {row["id"] for row in rows}
    submitted = defaultdict(list)
    unexpected = []
    for number, item in enumerate(args.items, 1):
        idx = item.get("id") if isinstance(item, dict) else None
        if type(idx) is int and idx in expected:
            submitted[idx].append(item)
        else:
            unexpected.append({"item": number, "error": "id must be an integer in this claim"})

    rejected = []
    accepted = 0
    for row in rows:
        idx = row["id"]
        items = submitted[idx]
        if not items:
            error = "missing result"
        elif len(items) > 1:
            error = "duplicate id in submission"
        else:
            error = translation_error(items[0], row["en"])
        if error:
            attempts = row["attempts"] + 1
            db.execute("UPDATE jobs SET attempts = ?, error = ? WHERE id = ?", (attempts, error, idx))
            rejected.append({"id": idx, "error": error, "failed": attempts == MAX_ATTEMPTS})
        else:
            item = items[0]
            db.execute(
                "UPDATE jobs SET zh = ?, queries = ?, accepted_by = ?, error = NULL WHERE id = ?",
                (item["zh"], encode(item["queries"]), args.worker, idx),
            )
            accepted += 1

    close_claim(db, args.claim)
    return {
        "accepted": accepted,
        "rejected": rejected,
        "unexpected": unexpected,
        "progress": status(db, args),
    }


def release(db, args):
    check_claim(db, args)
    close_claim(db, args.claim)
    return {"released": args.claim}


def status(db, args):
    counts = dict(db.execute(
        """SELECT CASE
               WHEN zh IS NOT NULL THEN 'accepted'
               WHEN claim_id IS NOT NULL THEN 'claimed'
               WHEN attempts = ? THEN 'failed'
               WHEN attempts > 0 THEN 'retry'
               ELSE 'pending'
           END AS state, COUNT(*) FROM jobs GROUP BY state""",
        (MAX_ATTEMPTS,),
    ))
    progress = {state: counts.get(state, 0) for state in ("pending", "claimed", "retry", "failed", "accepted")}
    progress["total"] = sum(counts.values())
    progress["accepted_by_worker"] = dict(db.execute(
        "SELECT accepted_by, COUNT(*) FROM jobs WHERE zh IS NOT NULL GROUP BY accepted_by"
    ))
    if getattr(args, "failed", False):
        progress["failures"] = [
            dict(row)
            for row in db.execute(
                "SELECT id, attempts, error FROM jobs WHERE attempts = ? ORDER BY position",
                (MAX_ATTEMPTS,),
            )
        ]
    return progress


def export(db, _args):
    for row in db.execute("SELECT id, en, zh, queries FROM jobs WHERE zh IS NOT NULL ORDER BY id"):
        record = dict(row)
        record["queries"] = json.loads(record["queries"])
        print(encode(record))


def positive_int(value):
    number = int(value)
    if number < 1:
        raise argparse.ArgumentTypeError("expected a positive integer")
    return number


def worker_name(value):
    if not value.strip():
        raise argparse.ArgumentTypeError("expected a nonempty worker name")
    return value


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db", type=Path, required=True, help="local SQLite queue file")
    commands = parser.add_subparsers(dest="command", required=True)

    init = commands.add_parser("init", help="initialize from local dataset inputs")
    init.add_argument("--captions", type=Path, required=True)
    init.add_argument("--split", type=Path, required=True)
    init.add_argument("--ids", type=Path, required=True, help="curated JSON array of source IDs")
    init.add_argument("--holdout", type=Path, required=True, help="frozen validation IDs")
    init.add_argument("--existing", type=Path, nargs="+", default=[], help="accepted JSONL shards")
    init.add_argument("--glossary", type=Path, help="TSV with en, zh and optional count")
    init.set_defaults(run=initialize)

    take = commands.add_parser("claim", help="get or reopen this worker's current sub-batch")
    take.add_argument("--worker", type=worker_name, required=True)
    take.add_argument("--size", type=positive_int, default=BATCH_SIZE)
    take.set_defaults(run=claim)

    save = commands.add_parser("import", help="validate and save one claim's results")
    save.add_argument("--input", type=Path, help="response JSON file (default: stdin)")
    abandon = commands.add_parser("release", help="return a claim to the queue without using an attempt")
    for command, handler in ((save, import_results), (abandon, release)):
        command.add_argument("--worker", type=worker_name, required=True)
        command.add_argument("--claim", type=positive_int, required=True)
        command.set_defaults(run=handler)

    report = commands.add_parser("status", help="show progress")
    report.add_argument("--failed", action="store_true", help="include exhausted IDs and their last errors")
    report.set_defaults(run=status)
    commands.add_parser("export", help="write accepted training rows as JSONL to stdout").set_defaults(run=export)

    args = parser.parse_args()
    if args.command == "claim" and args.size > BATCH_SIZE:
        take.error(f"--size must be at most {BATCH_SIZE}")
    return args


def main():
    args = parse_args()
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    sys.stdin.reconfigure(encoding="utf-8-sig")
    try:
        if args.command == "import":
            response = read_json(args.input) if args.input else json.load(sys.stdin, object_pairs_hook=unique_keys)
            if not isinstance(response, dict) or not isinstance(response.get("items"), list):
                raise ValueError('Expected a JSON object with an "items" array')
            args.items = response["items"]

        writes = args.command in ("init", "claim", "import", "release")
        mode = "rwc" if args.command == "init" else "rw" if writes else "ro"
        uri = f"{args.db.absolute().as_uri()}?mode={mode}"
        with closing(sqlite3.connect(uri, uri=True, timeout=30)) as db, db:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys = ON")
            if writes:
                db.execute("BEGIN IMMEDIATE")
            elif args.command == "status":
                db.execute("BEGIN")
            version = db.execute("PRAGMA user_version").fetchone()[0]
            if args.command == "init":
                if version:
                    raise ValueError("Queue database is already initialized")
            elif version != 1:
                raise ValueError("Expected an initialized translation queue database")
            result = args.run(db, args)
        if result is not None:
            print(encode(result))
    except (OSError, ValueError, sqlite3.Error) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
