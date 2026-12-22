# Offline translation queue

Prepare and validate Chinese translations for a curated set of Pixel Atlas training captions. The queue runs with Python 3.9+ and its standard library. It reads local files and writes to a local SQLite database and stdout. Translation is a manual step. The tool makes no network requests, runs no translator, and requires no accounts or paid services.

## Initialize

Run these commands from the repository root in a POSIX shell. Put inputs, queue databases, and results in a local working directory.

```sh
W=.local/atlas-translation
mkdir -p "$W"
translate() { python3 -B pipeline/translation/translate.py --db "$W/queue.sqlite" "$@"; }

translate init --captions "$W/captions.json" --split "$W/split.npy" \
  --ids "$W/train-ids.json" --holdout "$W/dev.json" \
  --existing "$W"/baseline-*.jsonl --glossary "$W/glossary.tsv"
```

| Input | Format |
| --- | --- |
| `--captions` | UTF-8 JSON array of English captions in original dataset order. The zero-based row is the ID. |
| `--split` | The corresponding one-dimensional integer or boolean `split.npy` from the same dataset version, with 0 for official train and 1 for official validation. |
| `--ids` | A JSON array of unique, curated source IDs in the order you want to process them. |
| `--holdout` | The frozen development JSON array from the [training pipeline](../training/README.md#freeze-the-development-split). Use `[]` only for a run with no additional holdout. |
| `--existing` | Optional accepted translation JSONL shards. Pass all shards that should count as already done. They use the training loader's schema, including optional queries. Identical copies are allowed and conflicts stop initialization. |
| `--glossary` | Optional UTF-8 TSV with `en`, `zh` and an optional `count` column, with or without those column headers. |

Omit optional arguments when the files are absent. Official validation IDs, frozen holdout IDs, and already accepted IDs are filtered before the remaining IDs are grouped into numbered batches of up to 500. An ID from an earlier failure log stays eligible if it is in the curated list and passes these filters. The queue keeps the eligible captions and glossary locally, so subsequent commands only need the database.

## Claim and translate

```sh
translate claim --worker desk-a --size 100 > "$W/desk-a-claim.json"
```

Each packet gives a claim number, the batch number, the attempt number, the rows' `id` and `en`, and glossary entries that match complete words or phrases in that packet, ignoring case. Omit `--size` to request up to 500 rows. Use a smaller size to work through a batch in pieces. A claim stays within one batch. A packet with `"claim":null` means no items are currently available. Check status for work already claimed by other workers.

Use distinct worker names for parallel sessions on the same machine and point them at the same database on a local disk. A worker has one open claim at a time. Run the same claim command after an interruption to retrieve that claim. If a worker has stopped and its claim should be made available again, use `translate release --worker desk-a --claim 1` with its actual claim number. This preserves the attempt count and closes the old claim number.

Write short, natural Simplified Chinese as you would describe a sprite. Preserve the colors, quantities, materials, and other details. Follow the packet glossary and supply two distinct 2–6 character search terms a Chinese-speaking player might use. Save a UTF-8 JSON response in this shape using the IDs in your packet.

```json
{"items":[{"id":12,"zh":"蓝色药水","queries":["蓝色药水","魔法药水"]}]}
```

## Import, retry, and export

Replace the sample claim number with the `claim` value in the packet.

```sh
translate import --worker desk-a --claim 1 --input "$W/desk-a-results.json"
translate status --failed
```

Omit `--input` to read the response from stdin. If you include `en`, it must match the source exactly. The queue attaches the canonical `en` to every accepted row. It checks for nonempty `zh` and rejects unexpected English tokens. Source tokens, single letters, and alphanumeric model-like tokens are allowed. Queries must be distinct, contain Han characters, and use 2–6 characters each from Han, ASCII letters, or digits. Review translation accuracy, Simplified Chinese usage, glossary adherence, and search usefulness during translation.

A readable response closes its claim and reports accepted, rejected, and unexpected items. Missing results and duplicate IDs in the response each count as one failed attempt for the affected ID. If you want to submit fewer items at a time, claim a smaller sub-batch. Valid rows are saved in the same transaction and only rejected rows go back into the queue. Subsequent claims prioritize retries. After the initial attempt and two retries, an ID appears in `status --failed` with its last error. A malformed response file or foreign, released, or consumed claim returns an error and leaves progress intact.

When the status shows no remaining work, export the accepted rows. Running export earlier produces a snapshot of accepted work so far.

```sh
translate export > "$W/extra-train.jsonl"
```

The export is sorted by source ID and uses the training schema `{"id":12,"en":"blue potion","zh":"蓝色药水","queries":["蓝色药水","魔法药水"]}`. Supply the new shard alongside the original accepted shards as `--translations` in the [training command](../training/README.md#train-and-resume). Keep using the same frozen `--holdout` manifest. The database and all imported and exported text can stay on your machine.

## Test

```sh
mkdir -p .local
TMPDIR="$PWD/.local" PYTHONDONTWRITEBYTECODE=1 python3 -B -m unittest discover -s pipeline/translation -v
```

The tests run the CLI in separate processes with synthetic data and cover split filtering, legacy shards, glossary matching, durable concurrent claims, per-ID retry, rollback, and training JSONL export.

## Measure caption coverage

The manual queue requests two search phrases per record. For a caption-only translation pipeline, the training loader and the coverage audit also accept simple JSONL rows such as `{"id":12,"en":"blue potion","zh":"蓝色药水","method":"reviewed"}`. Keep the original English string and image ID. Use a short method label to distinguish human translations, complete sentences translated by a model, verified reuse and translations assembled from reviewed source spans.

```sh
python3 -B pipeline/translation/audit_captions.py \
  --captions "$W/captions.json" --objects "$W/objects.json" --split "$W/split.npy" \
  --holdout "$W/dev.json" --existing "$W"/baseline-*.jsonl \
  --translations "$W"/accepted-*.jsonl --sample-size 40 > "$W/coverage.json"
```

The audit measures coverage across distinct eligible image IDs. With 1,409,404 images, the half-gallery threshold is 704,702 training IDs. Count only complete captions. Keep isolated names, spelling variants and generated queries outside these shards. A matching source sentence on two images can produce two eligible IDs and only one distinct English sentence. The report keeps both counts. It omits reserved rows in the historical baseline, rejects reserved IDs in new shards, de-duplicates identical translations for an ID, and fails on conflicts or source mismatches.

A coverage count is a structural check. It does not certify semantic accuracy. Inspect the stable `review_ids` samples from both the historical and added captions, plus samples for each warning type. Use the source ID to look up the image, subject and original caption. Record the review sample size, defects, corrections and remaining uncertainties separately. Review examples from rare subjects and complex descriptions as well as frequent phrases. The report contains IDs for local inspection and should stay with the training data.
