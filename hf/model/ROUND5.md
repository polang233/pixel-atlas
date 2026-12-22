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

# Pixel Atlas bilingual search encoder · Round 5

**V5 is for research comparisons only. V3 remains the recommended encoder.** All six V5 candidates failed the acceptance criteria. The highest scoring candidate, `formal-B`, was locked before the blind test. Its development score was 28.1500% against 28.1708% for V3 on 480 queries. The score weights first-result accuracy and Precision@20 at 40% each and Hit@20 at 20%.

V5 retains the IBM Granite Embedding 97M Multilingual R2 architecture and tokenizer used by V3. Starting from V3, `formal-B` trained for 2,000 steps on bilingual expressions and direct image ranking while learning to preserve V3 outputs on earlier names and descriptions. The filtered set contained 1,308 machine-generated English and Chinese pairs across 1,104 subjects.

## Use

Select `model.int8.onnx`, `config.json`, `model.json`, `tokenizer.json` and `tokenizer_config.json` together under **Model & licences → Load local model**. With the package staged as `model-v5/` and the local semantic index available, run this command from the Pixel Atlas repository root.

```sh
node cli/pixel-atlas.mjs search "glowing ore" --base public/atlas --encoder model-v5
```

Encode raw English or Chinese without a prefix. Include special tokens and right-pad to 64 positions with ID 179935. The graph takes int64 `input_ids` and `attention_mask` of shape `[batch, 64]`. It returns float32 unit vectors named `embedding` of shape `[batch, 256]`. Rank the matching Pixel Atlas image vectors by cosine similarity.

## INT8 retrieval

Both models searched the same 1,409,404 images across 6,194 subjects by exact cosine similarity. The new blind test used a separate set of 480 queries. First-result accuracy and Hit@20 count queries with an accepted subject at rank one and anywhere in the first 20, respectively. Precision@20 is the share of accepted images across all 9,600 slots.

| Measure | V3 | V5 |
| --- | ---: | ---: |
| Blind test, correct first result | 123/480 | 117/480 |
| Blind test, Precision@20 | 25.95% | 25.80% |
| Blind test, Hit@20 | 261/480 | 264/480 |
| Earlier 240 queries, correct first result | 53/240 | 50/240 |
| Earlier 543 queries, correct first result | 79/543 | 77/543 |
| Historical examples, correct first result | 4/8 | 4/8 |
| Context queries, correct first result | 11/48 | 13/48 |
| Both meanings correct at rank one | 3/24 | 3/24 |

On standard catalog names, V5 lost 0.57 percentage points in English first-result accuracy and 0.55 percentage points in Chinese Precision@20 relative to V3.

V5 found an accepted image in the first 20 for three more blind queries but returned six fewer correct first results. Both models resolved both meanings in only three context pairs. Subject labels can miss errors in color, pose or context. Earlier tests measure regression, and prior training exposure limits claims about unseen subjects.

## Encoding time

These INT8 timings compare the two Granite encoders in the same interleaved Windows run on a Core i9-13900HX. Each used one thread, batch size one, 64 positions and 12 warm sweeps over 14 probes. Times include tokenization and encoding and exclude gallery search and rendering.

| Runtime, p50 / p95 in ms | V3 | V5 |
| --- | ---: | ---: |
| Native CPU | 56.26 / 103.41 | 55.13 / 107.85 |
| Chrome WASM | 124.10 / 180.90 | 122.90 / 189.16 |

## Export identity

The five web files total 124,113,899 bytes. FP32 is optional. Paths below are relative to the training run's `round5/` directory. The packager places each file at the package root under its original filename. See `NOTICE.txt` for upstream attribution.

| Export path | SHA-256 |
| --- | --- |
| `preview/packages/formal-B/web/model.int8.onnx` | `1637c74bb418b66b75f281eab8958c96591820a3d265339032959f3d8252547f` |
| `preview/packages/formal-B/web/config.json` | `6d2809e7ee18293e1befd72a830ff56d91c153c5b142b26ab98c18fdbda64cec` |
| `preview/packages/formal-B/web/model.json` | `bd5eb63eb68f58189c88d838b83a8bfcff781f2c40bbfe4181fbff51c3904f83` |
| `preview/packages/formal-B/web/tokenizer.json` | `51947676cae1f991fa51c6b9a24e14ee5460e5f0b9f692f13bb3159829d1592a` |
| `preview/packages/formal-B/web/tokenizer_config.json` | `129f2f7959142e255e5b2994d73633fb9f9c58881eb4148b9c68bb1b6a5fe7e2` |
| `preview/packages/formal-B/model.fp32.onnx` | `255c60a5b79aad57000f19bbf6d9ce3ef05c6e4f28a2829c2602253fb7805bed` |
