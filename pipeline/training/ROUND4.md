# Round 4 · Generalization and retention

The goal is to improve the first result for unfamiliar Chinese and English searches while retaining existing subject, caption and game retrieval. The reference gallery contains 1,409,404 sprites. All versions receive the original query without expansion, translation or subject filters.

## Corpus acceptance

The snapshot has one source ID per image and a Chinese candidate for every ID. Translation keys are shared when the English subject and caption match. The audit reconciled 870 processing receipts against their inputs and outputs. A successful receipt establishes provenance and structure. It cannot determine whether the wording matches the sprite.

The review combined the 7,087 outstanding keys (7,323 images) with unresolved historical comparisons. A second pass translated public English descriptions without access to earlier Chinese answers. Including 1,000 separately sampled images, 10,326 checks required 10,271 distinct references. Model and route checks passed for 53 reference batches. Responses that failed route verification were excluded.

| Outcome for targeted checks | Records |
| --- | ---: |
| Existing wording corroborated | 2,105 |
| Structural problem with a supported correction | 404 |
| Structural problem without a reliable correction | 49 |
| Inconclusive evidence | 6,768 |
| Total reviewed | 9,326 |

This panel deliberately concentrates difficult cases. It cannot estimate error prevalence. On the additional source-stratified sample of 1,000 images, the automated comparison confirmed no structural errors, but the source-weighted share without a confident decision was about 34.3%. Agreement between translations can still mask a shared mistake. Neither panel establishes a semantic accuracy rate.

## Training population

| Filter or population | Image IDs |
| --- | ---: |
| Full gallery | 1,409,404 |
| Prior split restrictions | 8,926 |
| Visual holdout check | 5,830 |
| Expression or family restrictions | 409,002 |
| Unresolved or confirmed issues | 7,631 |
| Earlier known issues | 67 |
| Excluded by at least one rule | 420,243 |
| Eligible for new training | 989,161 |

The exclusion rows overlap. A first-pass silhouette match flagged 151,924 images. Pixel and color checks, including reflected images, reduced that set to the 5,830 holdout anchors. The expression and family check removed 408,925 images based on family membership alone or in combination with other rules. An audit found no exclusions solely due to matching part of an English word.

The frozen set covers 4,397 of 6,194 subject labels. Of its image IDs, 339,064 could not be found in the recorded training history of the round 3 student. All 447 families held out of new training had some earlier supervision in the compared model lineages. Performance on these families measures transfer to new expressions under a restriction on **this round's** updates. It does not establish that the underlying concepts were unseen.

## Pilot comparison

Three 500-step pilots consumed the same 16,000 primary image IDs in the same order. A and B started from identical round 3 Granite weights. B also sampled augmented search expressions, replay examples and competing images for the ranking loss. Of 3,000 proposed expression pairs, 1,519 passed the filters with usable negatives. C used a multilingual MiniLM checkpoint with a different training history. Comparing A with B tests the bundled augmentation recipe. Comparing A with C also changes the starting model.

| INT8 encoder | First result | Precision@20 | Mean of both |
| --- | ---: | ---: | ---: |
| Round 3 reference | 17.24% | 16.55% | 16.90% |
| A · Granite control | 14.66% | 17.24% | 15.95% |
| B · Granite with additional supervision | 14.66% | 17.07% | 15.86% |
| C · MiniLM | 18.10% | 17.93% | 18.02% |

These are full-gallery scores on a development subset. The selection rule retained A as a control and advanced the better of B and C by the mean of the two columns. C advanced. The difference between B and A was less than one tenth of a percentage point on this measure. A short pilot alone cannot rule out benefits from a different augmentation schedule.

## Full training

A and C used the same sequence of 989,161 primary image IDs, an effective batch of 96, a peak learning rate of 0.000004 and 10,304 updates. The last batch had 73 primary examples. Both runs used a single laptop RTX 4070. The measured training loops took 2,261 seconds for A and 2,730 seconds for C. These times exclude data preparation, tokenization, evaluation and export. A preliminary A run stopped after 132 steps. The timed run restarted from the original weights with the same sample plan after a gradient check.

### Development results

The expression panel is a subset of 4,811 development queries. Scores below measure the 384 expressions against all 1,409,404 images. Precision@20 is the mean share of results carrying the target label.

| INT8 encoder | First result | Precision@20 |
| --- | ---: | ---: |
| Round 3 | 19.27% | 17.66% |
| A · Granite | 16.67% | 16.73% |
| C · MiniLM | 18.75% | 17.15% |

MiniLM was frozen as the round 4 comparison candidate. It did not pass the development check for replacing round 3. Its top-20 recall of the exact image from a Chinese description in the full gallery fell by 5.95 percentage points relative to round 3. The smaller paired-caption benchmark below uses a different pool and is reported separately.

## Frozen evaluation

A correct first result requires the target subject at rank one. A correct subject can still have the wrong color or action. Conversely, similar objects can have different source labels. All three models face the same image vectors.

| Encoder | Format | First result on 543 blind queries | Precision@20 |
| --- | --- | ---: | ---: |
| Round 2 | FP32 | 12.71% | 12.12% |
| Round 2 | INT8 | 12.52% | 12.20% |
| Round 3 | FP32 | 13.81% | 14.81% |
| Round 3 | INT8 | 14.55% | 14.95% |
| Round 4 C | FP32 | 16.02% | 14.87% |
| Round 4 C | INT8 | 16.21% | 14.74% |

The INT8 candidate retrieved the correct first subject for 88 of the 543 expressions, up from 79 for round 3. The top twenty were slightly less precise. Quantization had little effect on these two measures for C.

### Independent wording test

Two authors prepared 60 families with two English and two Chinese requests each. The 240-query file was hashed before training and given to the evaluation host after candidate selection. Its SHA-256 is `114459a83232aa54dfd626835409450f74ca1783d35d7dd82619c30eb278d240`. The unmatched panel removes exact and contiguous normalized occurrences in the checked text histories of all three models. It cannot exclude exposure during upstream pretraining.

| First result, INT8 | Round 2 | Round 3 | Round 4 C |
| --- | ---: | ---: | ---: |
| All 240 | 32 | 53 | 42 |
| Unmatched 206 | 27 | 38 | 37 |
| Game phrases, Chinese (60) | 11 | 13 | 12 |
| Game phrases, English (60) | 6 | 5 | 11 |
| Regional wording, Chinese (60) | 6 | 15 | 11 |
| Regional wording, English (60) | 9 | 20 | 8 |
| Both Chinese variants correct (60 families) | 1 | 4 | 2 |
| Both English variants correct (60 families) | 2 | 5 | 0 |
| All four variants correct (60 families) | 0 | 0 | 0 |

Of 240 first results, 21 improved and 32 regressed relative to round 3. Precision@20 fell from 20.08% to 14.19%. On the 206 unmatched queries it fell from 16.82% to 13.93%. English game phrasing improved even among the 56 unmatched English game examples (4 to 11 correct). The regional vocabulary slice accounted for the largest loss. Treat the small slices as diagnostics. The mixed findings do not justify promoting C for general use.

### Caption retention

The same 2,000 English and 500 Chinese queries were scored twice. The closed pool contains 2,000 images. The full pool has 1,409,404. Both require the original image ID. Only the final column accepts another image with the correct subject.

| INT8 encoder | Closed top-1 EN / ZH | Full top-1 EN / ZH | Full recall@20 EN / ZH | Full subject top-1 EN / ZH |
| --- | ---: | ---: | ---: | ---: |
| Round 2 | 94.05% / 84.80% | 18.65% / 12.60% | 73.80% / 56.40% | 75.10% / 57.20% |
| Round 3 | 93.55% / 86.40% | 18.05% / 12.80% | 72.15% / 59.20% | 74.75% / 61.40% |
| Round 4 C | 92.70% / 82.60% | 18.10% / 11.60% | 69.90% / 52.40% | 67.85% / 47.40% |

### Size and performance

Measured on the Windows comparison machine after training and separate from the other evaluation runs. The browser column measures text encoding using WebAssembly. The CPU search column measures full-bank retrieval separately.

| INT8 encoder | Bundle MiB | Native encoding p95 | Browser encoding p95 | CPU search p95 |
| --- | ---: | ---: | ---: | ---: |
| Round 2 | 118.4 | 29.2 ms | 119.6 ms | 60.6 ms |
| Round 3 | 118.4 | 21.3 ms | 117.7 ms | 45.8 ms |
| Round 4 C | 130.5 | 14.3 ms | 78.7 ms | 52.7 ms |

The candidate improves encoding latency at the cost of a larger download. The search stage showed no corresponding latency benefit. See the [round 4 model card](../../hf/model/ROUND4.md) for bundle identification and limitations.

### Browser verification

The exported Unigram tokenizer uses padding ID 1 and separator ID 2. The base checkpoint configuration lists padding ID 0, so read the export's configuration when padding inputs. A separate Windows test used Chrome 159, a single WebAssembly thread, ONNX Runtime Web 1.31.1 and Hugging Face Tokenizers 0.2.0. Browser token IDs and masks matched the Python tokenizer on six short and four overlength inputs, including 339 padding positions. The minimum cosine similarity to native ONNX Runtime was 0.99999969. This check covers ten inputs. The comparison preview also passed local desktop and narrow-screen tests with three versions, original PNGs and downloads.

## Context and regression checks

The context panel contains 12 English and 12 Chinese pairs. Each pair uses a shared term with two different intended labels or sets of labels. All 48 prompts passed the recorded training-text overlap check. The panel hash is `ba80f04696e609e8d0ced72a612b197786bf906927af82ae790e591efb5c0204`.

| INT8 result | Round 2 | Round 3 | Round 4 C |
| --- | ---: | ---: | ---: |
| Correct first result out of 48 | 12 | 11 | 12 |
| Both meanings correct out of 24 | 2 | 3 | 3 |
| First result belongs to the opposite sense | 1 | 1 | 0 |
| Historical exact-label cases out of 8 | 8 | 4 | 2 |

The new model often returned an unrelated label even when it avoided the opposite sense. The historical examples include previously supervised terms. A cherry tomato instead of a plain tomato and mashed or baked potatoes instead of whole potatoes count as different labels. The regression therefore includes both subtype errors and unrelated images.

**Decision.** Keep round 3 as the recommended general encoder. Preserve round 2 for regression comparison and round 4 C as an experiment. Do not tune on these newly opened panels and report them as unseen in a future round.
