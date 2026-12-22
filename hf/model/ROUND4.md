---
base_model: sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2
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

# Pixel Atlas bilingual search encoder · Round 4

**Experimental MiniLM candidate.** Keep [round 3](https://github.com/polang233/pixel-atlas/blob/main/hf/model/ROUND3.md) available for general retrieval. The candidate encodes text faster on the test machine and improved some English game queries. It lost accuracy on regional wording and Chinese descriptions.

## Intended use

Encode raw Chinese or English and rank the matching Pixel Atlas 256-dimensional image vectors by cosine similarity. This encoder retrieves existing sprites. It does not translate descriptions or generate artwork. The full catalog has 1,409,404 images. The original image index and the optional vocabulary-based web search are separate artifacts.

Use the five files from this export together. Select them under **Model & licences → Load local model** in Pixel Atlas, or run the CLI from the repository with the local image assets and dependencies installed.

```sh
node cli/pixel-atlas.mjs search "发光的矿石" --base public/atlas --encoder path/to/web
node cli/pixel-atlas.mjs search "glowing ore" --base public/atlas --encoder path/to/web
```

The bundled Unigram tokenizer uses no query prefix. Include special tokens, preserve the final separator on truncation and right-pad to 64 tokens. The graph expects int64 `input_ids` and `attention_mask` of shape `[batch,64]` and returns float32 unit vectors named `embedding` of shape `[batch,256]`. The student uses masked mean pooling and a learned projection from 384 dimensions.

Use padding ID 1 and separator ID 2 from this export. The standalone tokenizer was verified with Transformers 5.22.2. Keep the original tokenizer files together with the graph.

## Training and evaluation

The initial architecture is [multilingual MiniLM L12 v2](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2/tree/e8f8c211226b894fcb81acc59f3b34ba3efd5f42). This model continues from an earlier Pixel Atlas MiniLM checkpoint. One pass used 989,161 bilingual image-caption pairs from 4,397 subjects. The Chinese captions combine multiple translation methods and can contain errors. Training excluded unresolved flags and held-out data. Prior checkpoints still carry historical exposure to the subjects.

| INT8 evaluation | Round 3 | Round 4 |
| --- | ---: | ---: |
| First subject correct on 543 blind expressions | 79 | 88 |
| Mean precision@20 on those expressions | 14.95% | 14.74% |
| First subject correct on 240 independently authored expressions | 53 | 42 |
| First subject correct on 120 regional expressions | 35 | 19 |
| First subject correct on 120 game expressions | 18 | 23 |
| Correct in both contexts, 24 pairs | 3 | 3 |
| Eight historical regression examples | 4 | 2 |
| English / Chinese exact paired image, 2,000-image pool | 93.55% / 86.40% | 92.70% / 82.60% |
| Web bundle | 118.4 MiB | 130.5 MiB |
| Browser text encoding p95 | 117.7 ms | 78.7 ms |

The small candidate pool is much easier than free-text search across the full catalog. First-result scoring requires the designated subject label. A semantically related subtype can fail this test and a correct subject can have the wrong color or pose. No tested version consistently recognized every alternate name for a subject in the independent four-wording panel. The [experiment record](https://github.com/polang233/pixel-atlas/blob/main/pipeline/training/ROUND4.md) describes the evaluation and the decision to retain round 3.

## Artifact identity

The five-file web export contains 136,848,228 bytes. The SHA-256 of the evaluated INT8 graph is `f67570185d41c4d3abcd92f1116d241249647db4ac7eedcb13117e99f4277a3f`. The optional FP32 graph has SHA-256 `1ca0ee277556b95b8d78bd54407694f8c80805c0362b7a85aa99bb4878dad41a`.

See NOTICE.txt for upstream attribution. The base model, teacher, dataset and site code carry separate terms. Review distribution rights before publishing the adapted weights.
