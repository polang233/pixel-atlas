# Round 5 · Semantic supervision and image alignment

Round 5 tested whether adding image ranking to semantic supervision and replay improves bilingual search. Each encoder received the raw query. Every image search ranked the full gallery of **1,409,404 original images** by exact cosine similarity using the same fixed image vectors. Scoring used the original subject labels or image IDs only after ranking.

## Training

Both arms started from the V3 Granite 97M checkpoint and kept its tokenizer, 256-dimensional output and web architecture. Arm A learned bilingual expressions while preserving V3 predictions on earlier inputs. Arm B added image ranking. Targets from frozen V3 were cached on the CPU. V4 served as an independent MiniLM control.

### Data isolation

The normalized gallery covers 6,194 subjects. Rows retain source order within each split, with training rows first and validation rows second. Each maps back to its original image ID.

Automated checks reserved 921 subjects and 1,228 normalized strings. New supervision, replay, image selection and negative sampling had separate eligibility rules. Standard names for reserved subjects could recur only with evidence of prior use and only to reproduce V3 outputs. Of 12,388 possible names, the checks blocked 351 and found no training history for 64, leaving 11,973 across 6,171 subjects.

### Bilingual expressions

Both generators used the low effort setting. Each received public English subject names with batch-specific IDs and a request for two English–Chinese pairs per subject.

| Generator | Subjects | Pair slots | Independently scored | Initial pass | Retained | Successful calls | Gateway estimate (USD) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| OpenCode Go DeepSeek V4.1 Flash | 1,216 | 2,432 | 1,279 | 773 | 627 | 36 | 0.131254 |
| Gemini Helium | 1,397 | 2,794 | 1,681 | 907 | 681 | 30 | 0.931592 |
| Total | 2,613 | 5,226 | 2,960 | 1,680 | 1,308 | 66 | 1.062846 |

The gateway estimates cover successful calls only. Costs for 13 failed calls were unavailable, so the total amount charged is unknown. Two batches contained output from both sources. Recovery kept complete lines, retried only missing subjects and quarantined 15 malformed records.

Screening normalized text with NFKC and counted each rejected pair at its first failed check. One structurally valid DeepSeek pair contained placeholder text and was removed before the holdout and duplicate checks.

| Screening stage | DeepSeek | Helium |
| --- | ---: | ---: |
| Structurally valid pairs | 2,427 | 2,760 |
| Removed for placeholder text | 1 | 0 |
| Removed by initial checks, including reserved fragments | 447 | 564 |
| Removed for repeating a standard English or Chinese name | 408 | 155 |
| Removed for matching an earlier input exactly | 292 | 360 |

MiniLM ranked all 6,194 labels for each expression. A pair needed cosine similarity of at least 0.42 between expressions. The intended label had to rank in the top five in at least one language and the top 60 in both, with both margins at least −0.17. Further checks screened noisy pairs and holdout matches.

The 1,308 retained pairs covered 1,104 subjects (543 from DeepSeek and 561 from Helium), with no repeated expressions or cross-subject conflicts. MiniLM ranked the intended label in the top ten in both languages for 1,081 pairs. This count reflects prior filtering by the same encoder and carries no human validation.

Generator tags covered function (407), shape (272), context (237), colloquial usage (136), synonyms (135), game terminology (74) and regional usage (47). These tags give limited evidence of pairs contrasting two senses of the same term.

### Optimization

The 500-step pilots used 254 pairs across 226 subjects and saw the same 48,000 inputs in the same order. Both stayed within the drift limit. The two formal runs restarted from V3 and shared seed `513495`, learning rates and sample order.

Only Granite layers 8–11 and the final linear projection received gradients (9,538,560 parameters). The model stayed in evaluation mode with CUDA BF16 autocast. Fused AdamW used weight decay 0.01 and gradient norm clipping at 1. Learning rates rose linearly over the first 10% of updates to 0.000003 for Granite and 0.000006 for the projection, then decayed linearly through the final update.

Each formal update used a single batch of 96 inputs at 64 token positions. Each batch combined 16 bilingual pairs (32 expressions), 40 earlier names and 24 earlier descriptions. Over 2,000 updates each arm saw 64,000 expressions and 128,000 replay inputs (80,000 names and 48,000 descriptions). Independent checks matched both runs to the planned order across all 192,000 inputs, including 24,751 distinct strings.

### Loss

Each arm minimized the weighted sum of the following batch means. A subject's text anchor is the unit vector obtained by normalizing the sum of the frozen V3 embeddings of its English and Chinese names.

| Term | A | B | Per-example loss |
| --- | ---: | ---: | --- |
| Semantic anchor | 1 | 1 | Squared Euclidean distance from each expression to its subject anchor |
| Pair consistency | 0.20 | 0.20 | Squared Euclidean distance between the two expression embeddings |
| Text ranking | 0.04 | 0.04 | Cross-entropy over the target and 48 filtered rival anchors at temperature 0.055 |
| Output retention | 4 | 4 | Squared Euclidean distance to the frozen V3 prediction on each of the 64 replay inputs |
| Image ranking | 0 | 0.08 | Negative log probability of the target class plus three times the hinge loss below |

Arm B used 12 distinct images per class for one target and 32 rivals. For each class, divide the 12 query–image cosine similarities by 0.030 and take their log-sum-exp. A softmax over the 33 resulting logits gives the class probabilities. With `m` denoting each class's mean unscaled similarity, the hinge is `max(0, 0.025 + max(m_rival) − m_target)`. Its effective weight is `0.08 × 3 = 0.24`.

The ranking score for rivals was `0.7 × cosine(target text anchor, rival image centroid) + 0.3 × cosine(target image centroid, rival image centroid)`. Filters excluded classes with shared lexical components, Chinese substring matches, text similarity above 0.85 or image similarity above 0.93. Related subtypes could still pass. After removing held-out images and duplicates, arm B used 13,248 positive images (1,104 × 12) and 33,012 distinct images including rivals.

## Development results

First-result accuracy and Hit@20 measure the share of queries with an accepted result at rank one and anywhere in the first 20, respectively. For N queries, Precision@20 divides the number of accepted images by 20 × N slots. The [primary score](eval/README.md#paired-top-20-comparison) uses unrounded rates in `0.4 × first-result accuracy + 0.4 × Precision@20 + 0.2 × Hit@20`.

| Run | First result | Precision@20 | Hit@20 | Primary score |
| --- | ---: | ---: | ---: | ---: |
| V3 reference | 104 (21.6667%) | 2,191 (22.8229%) | 249 (51.8750%) | 28.1708% |
| Pilot A | 101 (21.0417%) | 2,168 (22.5833%) | 255 (53.1250%) | 28.0750% |
| Pilot B | 106 (22.0833%) | 2,190 (22.8125%) | 254 (52.9167%) | 28.5417% |
| Formal A | 99 (20.6250%) | 2,156 (22.4583%) | 253 (52.7083%) | 27.7750% |
| Formal B | 104 (21.6667%) | 2,176 (22.6667%) | 250 (52.0833%) | 28.1500% |

Formal B matched V3 at rank one and found an accepted image for one more query in the first 20. It returned 15 fewer accepted images across all slots, leaving its primary score 0.0208 percentage points below V3.

## Selection

Only the 480 development queries counted toward selection. The panel covered 120 labels, 105 scoring families and 60 paired comparisons. Game terminology, regional wording, paraphrases and word senses each contributed 60 English and 60 Chinese queries. Earlier suites served only as regression checks.

The six INT8 candidates comprised the two formal endpoints and four linear parameter blends. Each blend assigned 25% or 50% of the weight to one endpoint and the rest to V3. The pilots were ineligible. Training times and peak reserved GPU memory refer to the full runs on a Windows laptop with an RTX 4070.

| Arm | Endpoint score | 25% V5 score | 50% V5 score | Training time | Peak reserved memory | Median cosine to V3 on standard names |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 27.7750% | 28.0042% | 27.8833% | 85.91 s | 842 MiB | 0.997755 |
| B | 28.1500% | 28.1083% | 27.9542% | 106.11 s | 914 MiB | 0.997259 |

The frozen rule required at least the V3 primary score on the full development panel. It allowed a drop of at most 1 percentage point on each overall metric, 2 points on the primary score for each language or regional group and 3 points for each other declared group.

All six scored below V3's 28.1708%. The prespecified fallback locked the highest scorer, [`formal-B`](../../hf/model/ROUND5.md), as V5 for research only. The lock recorded all six package digests on 2026-12-19 at 20:13:22 UTC+8. No later scores affected selection.

### Artifact identity

Windows checks verified artifact identities, cached ranking digests and counts for all 72 combinations of panel, model and precision.

| Artifact | SHA-256 |
| --- | --- |
| Gallery source order | `9389f9c62d698b0e674edd945dacc671a7c0f24713bb396f80b827a41376e05b` |
| Stored image vectors | `9caaa246fa3817b2fac71fc3281f74ed3f6f4ea5f68e6223098bf256d85097dd` |
| Formal expression manifest | `244036b75f2170c5a4a1aa86b7b24c003a22eea623c5790493523d76dccba126` |
| Shared sampling plan | `31f1279f1e6e6c7da0a7fbf283cb89cd32ebb180f124e972b4b44b293efb303b` |
| Ordered inputs for each formal run | `ff852681ea6c08aced06c666b42a805022e6b073b5fb68c0684bbe7484914191` |
| V3 starting weights | `ef1dc47c088a21cbd644bc03a55660f752e1cda67bfe00c95d94b20ad2c25339` |
| V3 INT8 | `66db7036dd7917a6fc9bcb5b4401fa068f0846ca1f98946325d461d3aa118229` |
| V4 INT8 | `f67570185d41c4d3abcd92f1116d241249647db4ac7eedcb13117e99f4277a3f` |
| `formal-A` weights | `86ba411407d1a9c474c06dee3758ef8d3929926a9eb6f533f60a354bb1819907` |
| `formal-B` weights | `279d22bae8e4c3a806c1b3c26a0fc1457a6a1960efc91db39a254d89a35ca877` |
| `selection.lock.json` | `0b17137ad74536f9706e2e7c6a97dcc53a0250f341041247a72adb855d9f6aa9` |
| V5 `model.fp32.onnx` | `255c60a5b79aad57000f19bbf6d9ce3ef05c6e4f28a2829c2602253fb7805bed` |
| V5 `model.int8.onnx` | `1637c74bb418b66b75f281eab8958c96591820a3d265339032959f3d8252547f` |
| V5 `config.json` | `6d2809e7ee18293e1befd72a830ff56d91c153c5b142b26ab98c18fdbda64cec` |
| V5 `model.json` | `bd5eb63eb68f58189c88d838b83a8bfcff781f2c40bbfe4181fbff51c3904f83` |
| V5 `tokenizer.json` | `51947676cae1f991fa51c6b9a24e14ee5460e5f0b9f692f13bb3159829d1592a` |
| V5 `tokenizer_config.json` | `129f2f7959142e255e5b2994d73633fb9f9c58881eb4148b9c68bb1b6a5fe7e2` |

## Independent evaluation

The Windows blind test used 480 queries separate from development. An independent evaluator froze 240 external wordings before optimization. The Windows training filters had access to neither the wordings nor their topics. A separate external test covered 48 context queries. All three panels are now open and ineligible for future blind tests.

V5 placed fewer correct images first than V3 on both primary tests, though it found a match in the top 20 for three more Windows queries and one more external wording. Both 95% intervals for the primary score differences include zero. The paired bootstrap resampled whole families within each full panel, holding training fixed. Differences are in percentage points (pp).

| INT8 primary score | V3 | V4 | V5 | V5 − V3 (pp) | 95% interval (pp) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Windows blind | 31.5042% | 28.1833% | 31.0708% | −0.4333 | −1.37 to +0.46 |
| External wordings | 30.1167% | 26.9417% | 29.1917% | −0.9250 | −2.25 to +0.34 |

Each triple gives **correct first results / accepted top-20 slots / queries with a top-20 hit**. The four 60-query rows partition the external wordings. Gains count first results V5 got right and V3 got wrong. Losses count the reverse.

| INT8 panel | N | V3 | V4 | V5 | Gained / lost |
| --- | ---: | ---: | ---: | ---: | ---: |
| Windows blind | 480 | 123 / 2,491 / 261 | 100 / 2,144 / 262 | 117 / 2,477 / 264 | 8 / 14 |
| External wordings | 240 | 62 / 1,064 / 131 | 57 / 923 / 117 | 57 / 1,043 / 132 | 2 / 7 |
| Game, Chinese | 60 | 17 / 251 / 37 | 17 / 225 / 33 | 16 / 249 / 37 | — |
| Game, English | 60 | 9 / 175 / 28 | 14 / 198 / 29 | 8 / 173 / 29 | — |
| Regional, Chinese | 60 | 23 / 392 / 38 | 14 / 301 / 33 | 21 / 381 / 39 | — |
| Regional, English | 60 | 13 / 246 / 28 | 12 / 199 / 22 | 12 / 240 / 27 | — |
| External context | 48 | 21 / 397 / 34 | 15 / 316 / 37 | 21 / 396 / 34 | 1 / 1 |

Each model ranked all four wordings correctly in just one of 60 external families. On Windows, V3 answered both queries correctly in 9 of 60 pairs and V5 in 6.

| External rank-one outcome | V3 | V4 | V5 |
| --- | ---: | ---: | ---: |
| Both Chinese wordings correct (60 families) | 6 | 5 | 7 |
| Both English wordings correct (60 families) | 4 | 5 | 3 |
| Both senses correct (24 pairs) | 4 | 2 | 3 |
| Opposite sense returned (48 queries) | 3 | 0 | 3 |
| Other errors (48 queries) | 24 | 33 | 24 |

V5 correctly retrieved a beet where V3 returned red cabbage. It also replaced a correct grenade launcher with an acid gun. In the context test, V3 and V5 both found the ore cart, but V5 confused the naval mine with a proximity mine and lost the pair.

### Training exposure

The overlap check applied Unicode NFKC normalization and case folding, then kept only letters and numbers. Exact matches took priority over contiguous matches inside longer strings.

New training inputs matched no Windows queries and matched 4 external wordings exactly and 5 as substrings. Across all recorded training histories, 3 Windows queries matched exactly and 3 more as substrings. The corresponding counts for external wordings were 26 and 19.

None of the 48 external context queries matched any recorded training text, yet 11 targeted subjects that received new semantic supervision. The same supervision covered the targets of 16 external wordings. Pretraining exposure remains unknown.

| INT8 queries without a recorded text match | N | V3 | V4 | V5 | V5 − V3 score (pp) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Windows blind | 474 | 121 / 2,438 / 257 | 100 / 2,133 / 261 | 115 / 2,430 / 260 | −0.4135 |
| External wordings | 195 | 43 / 714 / 99 | 41 / 686 / 94 | 42 / 691 / 99 | −0.4410 |

Removing recorded matches left V5 six first results behind V3 on Windows and narrowed the external gap from five to one.

## Retention

The earlier wording and context panels are distinct from the external tests. Each description was scored twice against the full gallery, once for the original image ID and once for any image of the target subject. Under exact scoring, each top-20 hit contributes one accepted slot.

| INT8 panel | N | V3 | V4 | V5 |
| --- | ---: | ---: | ---: | ---: |
| Earlier wordings | 240 | 53 / 964 / 120 | 42 / 681 / 106 | 50 / 955 / 124 |
| Earlier expressions | 543 | 79 / 1,624 / 261 | 88 / 1,601 / 249 | 77 / 1,590 / 263 |
| Earlier context | 48 | 11 / 216 / 28 | 12 / 281 / 33 | 13 / 213 / 26 |
| Historical examples | 8 | 4 / 111 / 8 | 2 / 75 / 8 | 4 / 116 / 8 |
| English names | 6,194 | 4,807 / 91,967 / 6,152 | 4,644 / 88,729 / 6,160 | 4,772 / 91,451 / 6,151 |
| Chinese names | 6,194 | 4,532 / 86,806 / 6,089 | 3,346 / 62,911 / 5,640 | 4,508 / 86,129 / 6,092 |
| English descriptions, exact image | 2,000 | 361 / 1,443 / 1,443 | 362 / 1,398 / 1,398 | 360 / 1,442 / 1,442 |
| Chinese descriptions, exact image | 500 | 64 / 296 / 296 | 58 / 262 / 262 | 59 / 294 / 294 |
| English descriptions, subject | 2,000 | 1,495 / 23,849 / 1,988 | 1,357 / 20,918 / 1,970 | 1,493 / 23,729 / 1,986 |
| Chinese descriptions, subject | 500 | 307 / 4,817 / 471 | 237 / 3,410 / 446 | 305 / 4,785 / 470 |

Three declines from V3 exceeded the prespecified 0.5 pp tolerance for names and descriptions. First-result accuracy fell by 0.565 pp for English names and 1.000 pp for Chinese descriptions requiring the exact image. Precision@20 fell by 0.546 pp for Chinese names. V5 retained all of V3's first-result and top-20 hits on the eight historical examples.

Among 5,067 subjects with name replay and no new paired supervision, V5 had 37 fewer correct first results in English and 23 fewer in Chinese. Selection for supervision was nonrandom, so this comparison cannot isolate the effect of replay.

On the earlier 240 wordings, correct first matches rose from 67 to 68 for English catalog names and from 68 to 70 for Chinese names. Correct first results for images fell from 53 to 50 on the same queries.

## Quantization

On the 474 Windows queries without a recorded text match, V5 gained ten correct first results and lost ten against V3 in FP32. Each row below compares an INT8 encoder with its own FP32 version.

| Encoder | FP32 correct first | Gained | Lost | INT8 correct first |
| --- | ---: | ---: | ---: | ---: |
| V3 | 122 | 12 | 13 | 121 |
| V5 | 122 | 10 | 17 | 115 |

After quantization, five FP32 ties broke in favor of V5 and nine in favor of V3, a net change of −4 for V5. Seven V5 wins and five V3 wins became ties, contributing another −2. No win reversed directly.

The six-query shift in the V5 minus V3 gap comprised −4 on paraphrases, −3 on regional wording, 0 on game terms and +1 on senses. English and Chinese each accounted for −3. These paired changes at rank one cannot establish a general advantage for either encoder.

**V3 remains the recommended encoder.** Deployment required both an improvement on independent tests and retention of earlier performance. V5 met neither criterion.

## Runtime

The Windows benchmark interleaved the three INT8 encoders on a Core i9-13900HX. Each used one thread, batch size one and 64 token positions for 12 measured sweeps over 14 probes after warm-up. Times include tokenization and encoding, excluding gallery search and rendering. Chrome ran ONNX Runtime Web in a separate WebAssembly worker.

| Encoder | Five web files (bytes) | Native CPU p50 / p95 (ms) | Chrome WASM p50 / p95 (ms) |
| --- | ---: | ---: | ---: |
| V3 | 124,117,884 | 56.26 / 103.41 | 124.10 / 180.90 |
| V4 | 136,848,228 | 41.91 / 78.11 | 98.55 / 156.99 |
| V5 | 124,113,899 | 55.13 / 107.85 | 122.90 / 189.16 |

V5 uses the V3 tokenizer with padding ID `179935`. Native and browser token IDs and attention masks matched, including on four long probes. Embedding cosine similarity exceeded 0.99999999 on every probe, with a maximum absolute difference of 0.000001736. The FP32 ONNX export differed from the checkpoint by at most 0.000001117.

## Visual encoder comparison

**Keep the 256-dimensional TinyCLIP gallery.** This separate diagnostic compared the existing pixel-art encoder at two output widths with [SigLIP 2 Base, patch 16 at 224 pixels](https://huggingface.co/google/siglip2-base-patch16-224/tree/75de2d55ec2d0b4efc50b3e9ad70dba96a7b2fa2). It did not influence selection of the text encoder. All three representations used the same 12,581 images and partitions.

The reference bank contained 20 images for each of 547 subjects. The query panel had 801 official validation images from 512 classes and 840 additional images from 35 targeted classes. The latter came from the training partition and included 552 game examples. Separation checks included original IDs, mirrored pixels, duplicate rendered RGB images and known caption units. Unobserved overlap with upstream pretraining remains possible.

| Measure | TinyCLIP 256 | TinyCLIP 512 | SigLIP 2 768 |
| --- | ---: | ---: | ---: |
| Correct nearest class centroid, official | 678/801 | 678/801 | 524/801 |
| Correct nearest image, official | 669/801 | 666/801 | 496/801 |
| Nearest-image Precision@20, official | 67.03% | 67.07% | 35.81% |
| Correct first image from English subject name | 525/547 | 520/547 | 382/547 |
| Image throughput per second | 163.6 | 163.6 | 101.7 |
| Peak allocated GPU memory in MiB | 484.6 | 484.6 | 1,671.1 |
| Estimated raw FP16 storage for the full gallery in GiB | 0.672 | 1.344 | 2.016 |

Both TinyCLIP widths came from the same forward pass. SigLIP 2 trailed TinyCLIP 256 by 21.60 percentage points in nearest-image accuracy on the official panel. The class-resampled interval was −25.06 to −18.17 points. On the game subset, SigLIP 2 retrieved 342 of 552 correct first images against 438 for TinyCLIP 256. SigLIP 2 alone found the target first for the English name `potato`, but the image queries for this class scored 16/24 versus 17/24. The pincushion queries scored 7/24 versus 20/24.

The SigLIP 2 weights matched SHA-256 `612923381c76ec5a9bed335d1c48827e3f2e506ac31b044b63b2031fadee6a0b`. A special-token warning came from the default configuration. The loaded tokenizer and embedding table both had 256,000 entries. All 547 English names fit within 64 positions without truncation. CPU replay using the official processor reproduced all top-20 IDs in order. An independent double-precision check reproduced 18,051 first results.

This small balanced test measures image separation and standard-name retrieval. It does not test a newly trained bilingual encoder in the SigLIP 2 space. The current TinyCLIP model has domain-specific training. The result supports keeping the existing index for this task and leaves other visual encoders and domain adaptation open for future comparisons.
