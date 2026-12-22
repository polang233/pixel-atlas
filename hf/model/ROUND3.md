---
license: apache-2.0
base_model: ibm-granite/granite-embedding-97m-multilingual-r2
datasets:
- Angais/pixel-art-atlas-1.4m
language:
- en
- zh
tags:
- pixel-art
- text-to-image-retrieval
- onnx
---

# Pixel Atlas bilingual search encoder · V3 (Round 3)

[Pixel Atlas (polang233)](https://github.com/polang233/pixel-atlas) developed V3, the optional text encoder for English and Simplified Chinese sprite search, by adapting [IBM Granite Embedding 97M Multilingual R2 (pinned commit `d0638e6`)](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2/commit/d0638e6c9b1f30388df3fd3187951b547c422883). It projects bilingual queries into the fixed 256-dimensional [TinyCLIP PixelArt](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt) image space by Tom Aarsen for cosine retrieval across the 1,409,404 sprites in [Angais/pixel-art-atlas-1.4m](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m). The INT8 web bundle totals **124.1 MB across five files** (`model.int8.onnx` is 98,814,229 bytes).

Pixel Atlas defaults to built-in bilingual vocabulary search in the browser. Visitors can select the five files on their device. A site configured with a V3 download URL can also offer a verified download that stays in browser storage. The **Pure V3** numbers below measure raw queries with exact full-gallery cosine similarity alongside the combined web modes.

（V3 基于固定版本 IBM Granite 97M Multilingual R2 适配，输出 256 维向量对齐 TinyCLIP PixelArt 图像空间，INT8 网页包五文件共 124.1 MB。网页默认使用内置双语词表，V3 需手动加载或按配置按需下载。）

## Usage

### Minimal Python and ONNX Runtime example

The prefix is empty. Load the tokenizer from the local bundle directory, truncate and right-pad to length 64, pass `int64` `input_ids` and `attention_mask`, and read the float32 unit vector output named `embedding` (`[batch, 256]`). For cosine image retrieval, take dot products against normalized 256-dimensional vectors from the same TinyCLIP PixelArt image space.

```python
from pathlib import Path
import numpy as np
import onnxruntime as ort
from transformers import AutoTokenizer

bundle = Path("path/to/web")
tokenizer = AutoTokenizer.from_pretrained(bundle, local_files_only=True, use_fast=True)
session = ort.InferenceSession(str(bundle / "model.int8.onnx"), providers=["CPUExecutionProvider"])

# Empty prefix. Fixed length 64 matches the evaluated browser pipeline.
queries = ["发光的矿石", "glowing ore"]
encoded = tokenizer(
    queries,
    padding="max_length",
    truncation=True,
    max_length=64,
    return_token_type_ids=False,
    return_tensors="np",
)
inputs = {
    "input_ids": np.asarray(encoded["input_ids"], dtype=np.int64),
    "attention_mask": np.asarray(encoded["attention_mask"], dtype=np.int64),
}
embeddings = session.run(["embedding"], inputs)[0]  # shape [batch, 256], unit norm
```

### Browser, helper script, and CLI

For browser inference in a local Explore or Space build, open **Model & licences → Load local model** and select the five files from one verified export together (`model.int8.onnx`, `config.json`, `model.json`, `tokenizer.json`, and `tokenizer_config.json`). For command-line encoding or full retrieval with a compatible local image index, use the [helper script](https://github.com/polang233/pixel-atlas/blob/main/pipeline/training/infer.py) or CLI in the source checkout.

```sh
python pipeline/training/infer.py --bundle path/to/web --precision int8 '发光的矿石' 'glowing ore'
node cli/pixel-atlas.mjs search 'glowing ore' --base public/atlas --encoder path/to/web
```

The ONNX graph declares a dynamic sequence axis, and passing shape `[batch, 64]` matches the evaluated browser parity path.

## Data and training

The student descends from [Granite Embedding 97M Multilingual R2 (commit `d0638e6`)](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2/commit/d0638e6c9b1f30388df3fd3187951b547c422883) and an earlier Pixel Atlas bilingual encoder. V3 trained on paired English and Chinese descriptions for **729,600 distinct source image IDs**, including 631,090 additions. Some sprites share captions, leaving 728,733 distinct English descriptions. Most added translations were composed from reviewed source spans with context-dependent Chinese rendering. A text-based review of 500 random pairs found 12 clear errors and 55 minor problems, and later edits stay separate from the training inputs.

Separately from V3's 729,600-ID training pool, Pixel Atlas generated machine-translated Chinese caption candidates across all 1,409,404 original sprite IDs (paired with upstream English captions from Angais, which can themselves disagree with the rendered sprite). The [published bilingual dataset](https://huggingface.co/datasets/polang233/pixel-atlas-bilingual) provides these rows in the optional `captions` config, with `data/captions.csv.gz` for the Viewer and `data/captions.jsonl.gz` for download. The `candidate`, `needs_review` and `withheld` statuses record screening results. See `caption-stats.json` for exact counts. The translations have not all been reviewed by humans, and a Chinese translation may be null. The default map config stays unchanged, static Space builds omit these candidates, and the website can optionally load screened `candidate` items locally.

Following a semantic augmentation step, the model trained on the expanded caption pool and then received 1,500 image-ranking updates. Tests used the same original gallery across versions. The [experiment report](https://github.com/polang233/pixel-atlas/blob/main/pipeline/training/ROUND3.md) documents matched controls, exclusions, and evaluation. Exact weight reproduction requires the same upstream snapshots, translation shards, prior checkpoints, and holdouts. To reproduce inference with the measured export, verify the staged bundle checksums and record the semantic index generation used for retrieval.

## Evaluation

First-result accuracy checks whether the top-ranked image shares the intended original subject label. Closely related subtypes can carry different labels, and an exact label match can still miss a requested color, action, or setting.

### Frozen 240-query bilingual benchmark (model vs. web pipeline)

![Full-gallery retrieval comparison across Vocabulary Precise, Pure V3, Web V3 Precise, and Web V3 Explore on 240 bilingual queries](../../docs/figures/search-results-en.svg)

The benchmark covers all 1,409,404 sprites and uses a frozen set of 240 independent queries (120 English and 120 Chinese across common, paraphrase, regional, gaming, polysemous, and style/scene categories).

| Mode | Top-1 hits (/240) | Hit@20 (/240) | P@20 |
| --- | ---: | ---: | ---: |
| Vocabulary Precise (web default) | 103 | 125 | 40.33% |
| Pure V3 (full-gallery exact cosine) | 107 | 173 | 36.69% |
| Web V3 Precise | 114 | 174 | 41.83% |
| Web V3 Explore | 107 | 189 | 13.83% |

**Hit@20** counts queries with at least one matching subject label inside the top 20 results. **P@20** is the share of matching labels across 20 slots per query, counting unfilled slots as misses.

Pure V3 ranks all 1,409,404 vectors by raw cosine similarity with no synonym table or subject lock. **Web V3 Precise** keeps full dataset subjects and recognized aliases protected so the model leaves exact subject hits intact (styles can still rerank within them). Moving from Vocabulary Precise to Web V3 Precise recorded 38 top-1 improvements and 27 regressions, with both scoring 37/40 on common queries. **Web V3 Explore** loosens those constraints for higher Hit@20 at lower P@20. These pre-release local measurements reflect this fixed test set and leave complex style combinations and gaming terminology as known weak points.

### Round 2 vs. Round 3 raw-query diagnostics

| Full-gallery score | Round 2 INT8 | Round 3 INT8 |
| --- | ---: | ---: |
| 6,194 Chinese catalog names | 68.07% | 73.17% |
| 6,194 English catalog names | 77.69% | 77.61% |
| 463 held-out expressions | 74/463 | 91/463 |
| 234 expressions with no new family augmentation | 39/234 | 43/234 |
| 77 gaming expressions within the blind test | 22/77 | 19/77 |
| Eight supervised examples from round two | 8/8 | 4/8 |

The new test questions were withheld from selection. The 463-query result includes 39 gains and 22 losses, and the 234-query subset includes 14 gains and 10 losses. Broad transfer to unfamiliar terms remains limited. In particular, the game subset lost first-result accuracy even though the fraction of correctly labeled images in the first twenty rose from 22.40% to 25.97%. The eight historical cases include confusion between tomatoes and tomato-shaped objects, and between plain and baked potatoes.

On a separate 2,000-image paired-caption test, English top-1 changed from 94.05% to 93.55% for 2,000 queries. Chinese top-1 changed from 84.80% to 86.40% for 500 queries. Round 3 top-10 was 99.85% in English and 99.40% in Chinese. These smaller-pool results do not predict the usefulness of arbitrary searches over the full gallery.

A separate [144-query wording test](https://github.com/polang233/pixel-atlas/blob/main/pipeline/training/eval/wording-pairs.jsonl) improved from 30 to 41 correct first results. On its stricter 105-query subset with no exact or contiguous occurrence in the checked text, correct first results rose from 17 to 22. Neither model retrieved the correct subject first for every wording of any of the 36 tested subjects. Keep the earlier version available when comparing unfamiliar expressions.

## Runtime

The five-file INT8 web bundle totals **124.1 MB** (`model.int8.onnx` is 98,814,229 bytes).

| Measurement | Condition | Median (p50) | p95 |
| --- | --- | ---: | ---: |
| Raw WASM encoding | Headless Chrome, 1 thread, 144 warm queries | 87.15 ms | 99.21 ms |
| Native CPU encoding | 4 threads, 148 single queries | 4.30 ms | - |
| Web V3 Precise end-to-end retrieval | Local Windows Chrome, pre-release build | 445 ms | 526 ms |

Raw encoding figures include tokenization and exclude index lookup, rendering, and download. End-to-end retrieval figures exclude model download and represent a pre-release local measurement. Across all 24 browser parity inputs, token IDs and masks matched Python exactly, with minimum cosine similarity above 0.99999995 against Python INT8.

## Provenance

INT8 SHA-256 is `66db7036dd7917a6fc9bcb5b4401fa068f0846ca1f98946325d461d3aa118229`. Optional FP32 SHA-256 is `d4aacb5b8e93a95e8da9520507535a4faecb817acbf3371d4c2325defee5d600`.

IBM distributes the [pinned Granite base under Apache-2.0](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2/blob/d0638e6c9b1f30388df3fd3187951b547c422883/LICENSE). IBM derived its 180,000-token BPE tokenizer by pruning [OpenAI's GPT-OSS tokenizer at revision `b5c939d`](https://huggingface.co/openai/gpt-oss-120b/tree/b5c939de8f754692c1647ca79fbf85e8c1e70f8a), also distributed under [Apache-2.0](https://huggingface.co/openai/gpt-oss-120b/blob/b5c939de8f754692c1647ca79fbf85e8c1e70f8a/LICENSE). See [IBM's tokenizer attribution](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2/blob/d0638e6c9b1f30388df3fd3187951b547c422883/README.md#tokenizer-attribution).

Pixel Atlas adapted the encoder through bilingual distillation and image ranking, added a 256-dimensional projection and normalization, and exported the graph to ONNX with an INT8 variant. The export re-serializes IBM's fast tokenizer into `tokenizer.json` and `tokenizer_config.json`, writes the adapted encoder configuration to `config.json`, and provides the web runtime settings in `model.json`.

Tom Aarsen provided the [image vectors](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt/discussions/1) and [English text teacher](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt-Text), both under Apache-2.0. The [Angais dataset card](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m#rights-and-provenance) documents sprite provenance and usage constraints. General-purpose similarity and retrieval on other image collections have not been evaluated.

Pixel Atlas (polang233) licenses the adapted V3 weights under [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0). The public source repository provides code and documentation, with code under MPL-2.0 and original Pixel Atlas data contributions under CC BY 4.0. Any separate distribution of the V3 weights must include the Apache-2.0 license text and the modification and attribution notice.

（像素星图（polang233）的 V3 适配权重采用 Apache-2.0，源码采用 MPL-2.0，项目新增的原创数据采用 CC BY 4.0。源码仓库公开代码与文档，单独分发权重时须附 Apache-2.0 许可正文、修改和署名声明。）
