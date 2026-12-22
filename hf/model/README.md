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

# Pixel Atlas bilingual search encoder · Initial Granite pilot

This card documents the initial Granite export. [V3](https://github.com/polang233/pixel-atlas/blob/main/hf/model/ROUND3.md) is the recommended encoder for the first Pixel Atlas release.

（本卡记录首轮 Granite 实验。首版推荐 V3。）

A bilingual text encoder for finding 16×16 pixel art. The selected student is [Granite Embedding 97M Multilingual R2](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2) with a learned bias-free projection to 256 dimensions. Input is raw English or Simplified Chinese. Output is a unit vector in the PixelArt image embedding space.

Use cosine similarity with the corresponding image vectors. The INT8 graph is 98,814,229 bytes. The complete browser bundle, including tokenizer and configuration, is 124,117,884 bytes. The FP32 graph is 390,433,020 bytes.

## Training and evaluation

The pilot used matched English and machine-translated Chinese captions, generated Chinese search phrases, English-only captions, and the source author's fixed image vectors. Caption distillation uses the English [TinyCLIP text teacher](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt-Text). Training and evaluation are documented in the [Pixel Atlas pipeline](https://github.com/polang233/pixel-atlas/tree/main/pipeline/training).

| Development result | English top-1 / top-10 | Chinese top-1 / top-10 | Short-query overlap@20 / relevance ratio |
| --- | ---: | ---: | ---: |
| TinyCLIP teacher | 93.55% / 100.00% | 0.15% / 0.80% | 0.57% / 0.0654 |
| Initial Granite joint pilot | 32.35% / 76.85% | 44.30% / 88.65% | 4.97% / 0.7304 |
| Granite A · distillation only | 85.65% / 99.50% | 68.15% / 95.35% | 14.59% / 0.7814 |
| Granite B · scaled joint, epoch 1 | 88.30% / 99.50% | 72.20% / 96.85% | 13.41% / 0.7971 |
| Granite B · scaled joint, epoch 2 | 91.50% / 99.90% | 82.20% / 99.00% | 18.55% / 0.8292 |
| Granite B · scaled joint, epoch 3 | 91.90% / 99.95% | 84.70% / 99.20% | 20.27% / 0.8299 |
| E5 · epoch 3 | 87.35% / 99.55% | 69.75% / 95.95% | 13.55% / 0.7909 |
| MiniLM · epoch 3 | 90.95% / 99.90% | 80.35% / 97.95% | 19.56% / 0.8483 |
| Granite matched control · epoch 3 | 92.15% / 99.95% | 85.05% / 99.15% | 24.02% / 0.8427 |
| Granite · formal continuation | 92.25% / 99.95% | 86.15% / 99.30% | 26.86% / 0.8572 |
| Granite · formal INT8 | 91.75% / 99.95% | 85.75% / 99.25% | 26.96% / 0.8580 |

Caption recall used a 2,000-image development pool. Short-query metrics compare the top 20 results for 148 public Chinese queries with the teacher's English references over the full index. They measure teacher agreement. Granite had the highest caption recall in the matched comparison. MiniLM had the highest short-query relevance ratio. After a matched ablation, the final run continued from the Granite distillation-only checkpoint using a peak learning rate of 6e-6 and additional short bilingual phrases.

## Independent caption retrieval

The selected encoder was frozen before running the independent evaluation. The candidate pool contains 2,000 images from the original validation split outside the development set. English recall uses 2,000 queries and Chinese recall uses 500 translated queries against those same 2,000 images. These paired-caption tests measure retrieval of one designated sprite. They do not estimate the probability that a free-form query will find a useful sprite among 1.4 million candidates.

| Export | English top-1 / top-10 | Chinese top-1 / top-10 |
| --- | ---: | ---: |
| FP32 | 94.00% / 99.85% | 85.20% / 99.20% |
| INT8 | 94.25% / 99.85% | 85.40% / 99.20% |

On the development set, weight-only INT8 reduced English top-1 by 0.50 percentage points and Chinese top-1 by 0.40 points. In a separate 48-query test of subjects combined with scenes or styles, the subject-and-style subset lost 2.29 percentage points of top-20 overlap with the teacher after quantization. The small positive changes on the independent set do not establish an accuracy advantage. Native CPU inference with tokenization took 4.21 ms median and 5.22 ms p95 for the quantized model on the evaluation laptop. These timings exclude image search and rendering.

On the same Windows laptop in headless Chrome, a single-threaded Web Worker running ONNX Runtime Web 1.31.1 (WASM) and Hugging Face Tokenizers 0.2.0 took 91.70 ms median and 103.55 ms p95 over 96 warm encodings. Token IDs and attention masks matched Python for all 16 test inputs, including mixed-language text and truncation. Minimum cosine against the Python INT8 output exceeded 0.9999999. Browser latency excludes model download, index lookup and rendering.

The image bank is unchanged. On 148 Chinese development queries over 1,409,404 images, the INT8 model shared 26.96% of top-20 results with the English reference and achieved a teacher relevance ratio of 0.8580. Color phrases were easier (64.33% overlap), with much lower overlap for slang (9.38%) and scenes (8.00%). The teacher-agreement scores use the English reference embedding, not independent human judgments.

## ONNX usage

Once you have a compatible exported bundle, use the [local inference example](https://github.com/polang233/pixel-atlas/blob/main/pipeline/training/infer.py).

```sh
python pipeline/training/infer.py --bundle path/to/export --precision int8 \
  '蓝色史莱姆' 'glowing mushroom'
```

`model.int8.onnx` takes `input_ids` and `attention_mask` as INT64 tensors of shape `[batch, 64]`. Its `embedding` output is a float32 unit vector of shape `[batch, 256]`. Bundle files `tokenizer.json`, `tokenizer_config.json`, and `config.json` accompany the graph. The runtime reads `model.json` with fields `prefix`, `maxLength` (64), and `dimensions` (256). This Granite export uses an empty prefix. Right-pad with the configured pad token and retain the end token when truncating.

## Limitations and attribution

The image index consists of synthetic 16×16 sprites from [Angais/pixel-art-atlas-1.4m](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m). Image vectors come from [Tom Aarsen's TinyCLIP project](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt), with the vector license documented in the [author's clarification](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt/discussions/1). The original Granite base is distributed under Apache-2.0. Its tokenizer and encoder weights have been adapted for Pixel Atlas. The site source and the data catalog have separate licenses.

Machine translations can introduce spelling, wording, and domain biases. Style terms and slang can be ambiguous, and the teacher's references favor its English working vocabulary. Performance on general-purpose multilingual similarity tasks or other image collections has not been established.
