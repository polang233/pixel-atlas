---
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

# Pixel Atlas bilingual search encoder · Round 2

This text encoder retrieves 16×16 sprites using raw English or Chinese queries. It projects [Granite Embedding 97M Multilingual R2](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2) into the original [TinyCLIP PixelArt](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt) image space. Rank images by cosine similarity. The encoder has no runtime alias table, spelling conversion or label filter.

## Usage

The INT8 web bundle contains `model.int8.onnx`, `tokenizer.json`, `tokenizer_config.json`, `config.json` and `model.json`. Keep these five files together. Select them in Pixel Atlas under **Model & licences → Load local model**, or use the [local inference example](https://github.com/polang233/pixel-atlas/blob/main/pipeline/training/infer.py) from the project checkout.

```sh
python pipeline/training/infer.py --bundle path/to/web --precision int8 '西红柿' '马铃薯' 'blue potion bottle'
```

The prefix is empty. Include special tokens, preserve the end token when truncating and pad on the right. Both `input_ids` and `attention_mask` are int64 tensors of shape `[batch, 64]`. The float32 `embedding` output contains one unit vector of 256 components per query. The model requires a matching image index for retrieval.

## Training

The initial student distilled the [English text encoder](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt-Text) with 98,000 bilingual training captions and 200,000 additional English captions. The second round added 1,000 translated image descriptions and trained on alternate terms, traditional spellings and compositions. Common subject names also used average image features from the training pool. A final shared linear projection learned to separate similar-looking objects. It is folded into the exported weights.

See the [experiments and limitations](https://github.com/polang233/pixel-atlas/blob/main/pipeline/training/EXPERIMENTS.md) for sampling, controls, inclusion criteria and the evaluation protocol. The original training translations and checkpoints are separate from the source distribution.

## Evaluation

The evaluation keeps the gallery of 1,409,404 sprites fixed. A subject match means the first image has the requested original label. Closely related subtypes can have different labels. The evaluation measures label agreement without human relevance judgments.

| Full-gallery first-result test | Initial INT8 | Round 2 INT8 |
| --- | ---: | ---: |
| 238 held-out expressions | 50/238 | 62/238 |
| 131 public alternate expressions | 11/131 | 42/131 |
| Both public names correct | 9/131 | 36/131 |

Held-out expressions were frozen before training. The public examples include known training cases. For the 34 public expressions present in the second training plan, the initial and new encoders scored 5/34 and 27/34 respectively. The other 97 expressions improved from 6/97 to 15/97. The supervised examples 番茄, 西红柿, 土豆 and 马铃薯 all produced correct first results. Their success does not predict performance on unfamiliar names. In the blind English alias subset, only 1 of 35 cases was correct, down from 2 of 35.

On 6,194 catalog subjects, Chinese first-result label accuracy rose from 62.12% to 68.07% and English rose from 75.75% to 77.69%. The Chinese comparison had 717 gains and 349 regressions. Regional vocabulary and closely related objects remain challenging.

In a separate paired-caption check against the same 2,000 held-out images, English top-1 fell from 94.25% to 94.05% over 2,000 queries. Chinese top-1 fell from 85.40% to 84.80% over 500 queries. Top-10 recall stayed at 99.85% and 99.20% respectively. These tests measure designated sprite retrieval in a smaller gallery.

## Runtime and provenance

The INT8 graph SHA-256 is `38d3551a179a225eaff54b370ac1a8360e7c61910f35c91331a25a8f7c357d3f`. The matching optional FP32 graph SHA-256 is `674982d077b28a2ed1ed9cb07a5967ae3115a6c14d15c63923e469c1c2aa78c0`. Single-threaded WASM inference in headless Windows Chrome took 92.15 ms median and 104.21 ms p95 over 144 warm encodings. Minimum cosine against the Python INT8 runtime exceeded 0.9999999 on 24 inputs. Timings exclude download, search and rendering.

[Angais](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m) published the source sprites. [Tom Aarsen](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt/discussions/1) provided the image vectors and teacher. The original IBM Granite base and the image vectors use Apache-2.0. See the included notices and the upstream dataset's provenance and limitations. This encoder was evaluated for this gallery only.
