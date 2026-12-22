---
pretty_name: Pixel Atlas · Semantic landscape
language:
- en
- zh
tags:
- pixel-art
- image-retrieval
- embeddings
license: other
license_name: mixed
license_link: https://github.com/polang233/pixel-atlas#licences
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

# Pixel Atlas · Semantic landscape

A companion semantic map and retrieval index for [Angais/pixel-art-atlas-1.4m](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m). This independent project maps all 1,409,404 original 16×16 sprites into five continents and 24 bilingual regions, with localized names for all 6,194 subjects and 17 automated style prompts. Browse the [source and reconstruction tools](https://github.com/polang233/pixel-atlas).

![Semantic landscape map of 1,409,404 sprites grouped into five continents and 24 bilingual regions](../../docs/screenshots/en-explore.png)

（本数据包覆盖 1,409,404 张原始 16×16 素材的语义坐标、5 片大陆与 24 个双语地区、6,194 个双语主题名及 17 种自动风格标签，通过原始 ZIP 行号关联上游素材。）

## Joining the data

`data/landscape.csv.gz` lists all 1,409,404 rows in zero-based `datasetIndex` order. The Hub `train` split covers both upstream splits. Use `split.npy` from the original ZIP to recover training and validation membership.

| Column | Meaning |
| --- | --- |
| datasetIndex | Zero-based original ZIP row in `tokens.npy`, `objects.json`, and `captions.json` |
| cell | Row-major position in the base color map |
| subject, subjectZh | Original English subject and Simplified Chinese display name |
| x, y | Semantic map coordinates with origin at the top left |
| region, regionEn, regionZh | Numeric region ID plus English and Chinese place names for this build |
| styles | Zero or more candidate style IDs separated by a vertical bar |

Read the table with the Python standard library to look up sprites by master ID (`datasetIndex`) or English `subject`:

```python
import csv
import gzip

target_id = "42"
target_subject = "treasure chest"
matches = []

with gzip.open("data/landscape.csv.gz", "rt", encoding="utf-8", newline="") as f:
    for row in csv.DictReader(f):
        if row["datasetIndex"] == target_id:
            print("By ID:", row["datasetIndex"], row["subject"], row["subjectZh"], row["regionEn"])
        if row["subject"] == target_subject:
            matches.append(row)

print(f"Matched {len(matches)} rows for {target_subject}")
```

<!-- BEGIN CAPTIONS -->
## Bilingual captions (`captions` config)

For cross-lingual retrieval and research, this package also provides a separate `captions` config (`data/captions.jsonl.gz`). The `default` map table (`data/landscape.csv.gz`) adds no extra columns and can still be packaged on its own. Static Space builds do not ship these caption candidates, while the website can optionally load screened `candidate` Chinese items locally.

`data/captions.jsonl.gz` covers all 1,409,404 original sprite IDs in zero-based `datasetIndex` order, joining directly on the original ZIP row number (`tokens.npy`, `objects.json`, and `captions.json`). Each line uses five strict fields:

| Field | Type | Meaning |
| --- | --- | --- |
| `datasetIndex` | integer | Zero-based original ZIP row index (`0` to `1,409,403`) |
| `captionEn` | string | Upstream English caption from `Angais/pixel-art-atlas-1.4m` |
| `captionZh` | string \| null | Simplified Chinese machine translation added by Pixel Atlas, or `null` |
| `translationMethod` | `"machine"` \| null | `"machine"` when a Chinese translation is provided, or `null` |
| `translationStatus` | string | Quality status: `candidate`, `needs_review`, or `withheld` |

**All 1,409,404 Chinese descriptions in the first bilingual snapshot are machine translations.** Screening checks alignment and basic structure. It cannot establish translation accuracy or agreement with the image.

| Status | First snapshot | How to use it |
| --- | ---: | --- |
| `candidate` | 1,395,532 | Eligible for the optional website overlay. Start with these rows for retrieval experiments. |
| `needs_review` | 13,872 | Kept for inspection, including lower-confidence translations and machine repairs. Exclude these from the default display and review them before reuse. |
| `withheld` | 0 | Reserved for unavailable translations. Both `captionZh` and `translationMethod` would be null. |

（首批 1,409,404 条中文描述均为机器翻译，未经逐条人工审核。建议先用 `candidate`，另行检查 13,872 条 `needs_review`。）

The English captions come from [Angais/pixel-art-atlas-1.4m](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m) and can differ from the rendered sprite. Pixel Atlas assembled the full bilingual snapshot after the V3 training pool of 729,600 image IDs was frozen. Identical source descriptions can share a translation. This collection has not been reviewed line by line by humans. Check `caption-stats.json` for the counts and checksums of the specific build you downloaded.

Read `data/captions.jsonl.gz` and filter by `translationStatus` with the Python standard library:

```python
import gzip
import json

def bilingual_pairs(path):
    with gzip.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            row = json.loads(line)
            if row["translationStatus"] == "candidate" and row["captionZh"]:
                yield row["datasetIndex"], row["captionEn"], row["captionZh"]

count = sum(1 for _ in bilingual_pairs("data/captions.jsonl.gz"))
print(f"Found {count:,} candidate bilingual captions")
```
<!-- END CAPTIONS -->

## Package layout and verification

- `atlas/semantic/search`: quantized 256-dimensional serving index (4,096 centroids, sharded INT8 image vectors, subject postings, and precomputed bilingual vocabulary vectors) with its versioned `manifest.json`
- `atlas/semantic/map`: lossless WebP map tiles rearranged from original sprite pixels
- `atlas/semantic/styles`: original-ID bitmask and metadata for the 17 automated style prompts
- `vocabulary.json`: searchable bilingual terms and curated aliases

Every one of the 6,194 subjects has a Simplified Chinese display name. The original sprite ZIP remains in the upstream dataset.

To serve the local web app, pair these files with the matching base color atlas (including its sprite and caption tiles). Confirm that map, search, and style metadata share the base layout's `layoutSha256`, confirm that style metadata references the search manifest's `generation`, and verify all files against `SHA256SUMS`. See the [staging and reconstruction guide](https://github.com/polang233/pixel-atlas/tree/main/hf#local-builds).

## Retrieval baseline and optional V3 comparison

![Full-gallery retrieval comparison across Vocabulary Precise, Pure V3, Web V3 Precise, and Web V3 Explore on 240 bilingual queries](../../docs/figures/search-results-en.svg)

The Pixel Atlas search engine can use the included bilingual vocabulary alone or pair this index with the optional **V3 INT8** encoder (124.1 MB across five files). On the frozen first-release 240-query test set (120 English and 120 Chinese across six categories) over all 1,409,404 sprites:

| Mode | Top-1 hits (/240) | Hit@20 (/240) | P@20 |
| --- | ---: | ---: | ---: |
| Vocabulary Precise (included default) | 103 | 125 | 40.33% |
| Pure V3 (full-gallery exact cosine) | 107 | 173 | 36.69% |
| Web V3 Precise | 114 | 174 | 41.83% |
| Web V3 Explore | 107 | 189 | 13.83% |

**Hit@20** counts queries with at least one target-subject hit in the top 20 results. **P@20** measures the share of target-subject hits across 20 slots per query, counting unfilled slots as misses. Pure V3 ranks by raw cosine similarity, whereas Web V3 Precise protects full dataset subjects and recognized aliases (38 top-1 gains and 27 regressions over Vocabulary Precise, with both at 37/40 on common queries). Web V3 Explore trades P@20 for wider Hit@20. On local Windows Chrome, Web V3 Precise end-to-end retrieval measured p50 445 ms and p95 526 ms (excluding download) on the pre-release build.

## Method and limitations

Clustering uses the published 256-dimensional [TinyCLIP PixelArt](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt) image space, with curated continent contours and region names. Each sprite has one home on the map and can receive several style tags. Each of the 17 style prompts independently selects its 14,094 highest-scoring images (ties broken by ascending original ID). These automated tags can pick up shared color palettes or recurring motifs alongside broader visual themes, and a human-labeled benchmark is still needed. Inspect sprites before relying on aesthetic or factual attributes. Upstream English captions from Angais can contain errors or fail to match the rendered sprite, nearest-neighbor routing is approximate, and complex style or gaming wording remains a weak point in text search.

## Rights

- Original layout, derived catalog labels, and original translations by [Pixel Atlas (polang233)](https://github.com/polang233/pixel-atlas) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit Pixel Atlas and indicate changes when reusing these contributions.
- [Tom Aarsen's image vectors](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt/discussions/1) under Apache-2.0, normalized, quantized, and reorganized for search. See the included notice and license.
- The original sprites and captions retain Angais's CC0 dedication within its stated limits. Generated with Krea 2. The upstream [rights and provenance notes](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m#rights-and-provenance), Krea terms, and third-party rights remain relevant.
