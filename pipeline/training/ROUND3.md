# Transfer to new search terms

The third round tests two claims separately. Do more translated sprite descriptions improve image retrieval? Can a single exported text encoder retrieve the right images for unfamiliar words and expressions? The comparison uses the same 1,409,404 image vectors and original subject labels as round two. The retrieval path uses raw text, the encoder and cosine ranking. There is no query replacement or label filter.

## Held-out expressions

Separate authors prepared evaluation prompts and training examples. From 900 candidate prompts the split rejected 91 whose normalized query or designated phrase overlapped previous material and one historical regression. The remaining 808 prompts formed 544 connected groups. Topics related by their head word, declared meaning or overlapping aliases were kept together. The split was frozen before training. No scores determined membership.

| Expression type | Development | Final |
| --- | ---: | ---: |
| Chinese alias | 38 | 52 |
| Regional vocabulary | 59 | 79 |
| Game terminology | 62 | 77 |
| English alias | 62 | 86 |
| Informal English | 56 | 87 |
| Contextual description | 68 | 82 |
| **Total** | **345** | **463** |

The development split has 311 subjects and the final split has 415. For the stronger transfer test, 826 subjects received no new descriptions or alias augmentation. This covers 174 development prompts and 234 final prompts. The subject may still be present in the original training data. Unseen means withheld from the checked project-specific training streams. The contents of base-model pretraining are unknown.

The [overlap checker](eval/README.md#separate-seen-terms-from-transfer) supports exact expressions, embedded phrases and explicit family IDs. The additional [public wording pairs](eval/wording-pairs.jsonl) are a separate diagnostic. They should be evaluated after selection, with training overlap reported independently.

## Translation and review

Half of the image collection is 704,702 unique original IDs. This is a coverage target, not an accuracy threshold. Count one usable bilingual description per eligible training image. Measure distinct English captions separately, since the original collection contains repetitions. The official validation split and frozen development IDs are excluded. Short queries, spelling variants and extra training passes do not increase the image count.

The source captions often contain an explicit subject, an optional viewpoint, modifiers, a detail clause and a palette. Translation uses reviewed translations of recurring source spans and context-dependent Chinese word order. It handles cases such as a bow on a gift, a cord around a bottle's neck and a three-quarter view. A complete translation must account for the entire source description. Unparsed or ambiguous sentences are set aside. The phrase tables are used in data preparation only.

From the former 99,000 training pairs, 472 label-only cases, four language issues and 14 length issues were excluded. The resulting baseline contains 98,510 IDs. The new training pool adds 631,090 IDs, comprising 630,254 first structured translations, 685 reuses of matching subject and English caption, and 151 exact matches to older translations. The combined pool has 729,600 source IDs and 728,733 distinct English descriptions. The new translations span 5,368 subjects. The older pool also covers the reserved subjects.

Records were saved in 1,263 packets of up to 500 new IDs and reread against source IDs, split membership, hashes and text checks. The longest accepted input had 44 tokens under the student tokenizer. Checksums and structural tests cannot establish whether a translation conveys the intended meaning. A terminology error can recur across many sentences. The initial pilot review found 15 clear errors and 21 minor issues in 250 randomly sampled rows. A separate high-risk sample was used to identify ambiguous wording. The 331 distinct pilot examples were excluded from the selected expansion.

Measure new shards independently with the [caption coverage audit](../translation/README.md#measure-caption-coverage). A pool count is distinct from the number of unique image IDs consumed by optimizer steps.

### Batches and independent review

The phrase review covered 3,500 candidate prefixes and 4,000 suffixes. Reviewers checked 2,000 initial rows in full, 668 additional risk cases, and 2,500 extension rows. Suggestions covered adjective attachment, count, location, materials and context-specific readings. An exact English match can reuse a reviewed translation for the same subject. Sampling cycles through eligible subjects with a randomized example order inside each subject.

After initial edits, a fresh, non-overlapping random sample of 500 English and Chinese sentence pairs contained 432 acceptable translations, 45 minor issues and 23 clear errors. This was a text review. It did not verify whether a source caption describes the image correctly. All 68 flagged sentences and 2,927 related translations were revised before the expansion. The 4.6% clear-error rate describes the sample **before** those corrections. The residual rate for the entire collection is unknown. An additional reserve of 25,258 rows did not enter either training plan.

### Separating exposure from translation volume

The matched expansion compares 5,700 steps of 192 inputs each. Both arms use the same 24 English replay slots, 24 older short-query slots and 16 semantic slots per step. The remaining 128 slots draw either repeated existing Chinese descriptions or an expanded pool sampled without replacement. This holds 364,800 slots constant, and the 729,600 varying slots receive the same number of updates. The independent variables are caption coverage, wording and the distribution of examples. The comparison does not isolate any one of these factors.

### Development checks

On 345 difficult development questions the previous INT8 encoder got 68 exact subject labels right, including 4 of 56 informal English expressions and 9 of 62 English aliases. A 1,700-step old-data control achieved 19.42% top-1 and 16.10% precision@20. An initial semantic augmentation achieved 18.55% and 17.14% respectively. The two measures moved in opposite directions. Choosing a model from examples it saw during training would obscure this distinction.

As a separate diagnostic, ranking 6,194 bilingual **text labels** with original multilingual encoders yielded 28.99% first-label accuracy for Granite, 29.28% for multilingual E5 Small and 23.19% for multilingual MiniLM. This task has fewer candidates than image search. It tests whether the starting encoders retain useful language relations. No label lookup is used to serve a query. Four direct interpolation trials with original embedding or lower-layer parameters scored at most 16.81% on the development image search and were discarded.

## Matched runs

Both large runs continued from the semantic augmentation checkpoint and finished all 5,700 steps. The expansion consumed all 729,600 distinct training IDs, including the 631,090 additions. The replay comparison occupied the same slots using 98,510 distinct IDs. After revisions to the reviewed translations, another 500-pair random review found 12 clear errors and 55 minor issues. The corrections to this last sample are separate from the inputs actually used in training. The measured models retain that residual translation noise.

| Training run | New expressions top-1 | New expressions precision@20 | Reserved families top-1 | Chinese names top-1 | English names top-1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Repeat prior captions | 19.42% | 17.93% | 18.39% | 72.13% | 78.11% |
| Expand captions | 17.10% | 17.29% | 16.09% | 74.09% | 78.30% |
| Expand then vary expressions | 22.03% | 19.43% | 18.39% | 74.31% | 77.90% |
| Expand then preserve lower layers | 19.71% | 18.59% | 17.82% | 73.38% | 77.93% |

The last two runs continued from the expansion for 1,500 updates on the same input plan. The inputs included 1,947 new expressions and 1,028 filtered spans. The preservation variant froze token embeddings and the first three layers and added a multilingual relation loss. The design compares that combination with ordinary fine-tuning. It does not isolate freezing from the additional loss.

The larger caption pool helped retrieve exact catalog labels, especially in Chinese. On the harder development questions the expansion alone lost eight correct first results compared with repeated captions. A smaller, varied set of expressions restored much of the missing performance. The family-reserved column is important for interpretation. A higher overall score can coexist with lower accuracy on subjects that received no direct augmentation. The table contains development results before final model selection and quantization.

## Selected encoder

The selected candidate continues from **Expand**. It adds 1,500 updates with an image ranking objective on 85,888 training images. Reserved families were excluded from the additional ranking bank, including its negative examples. The eight controlled runs and one untrained parameter average were checked against their recorded inputs. The final model uses one set of weights and the original INT8 quantization format. The trial with groups of 64 weights increased the model by about 5 MB without a consistent benefit on withheld families. The deployed computation uses raw query text alone.

For the two ranking runs below the difference is the caption pool used during the previous 5,700 steps. The numbers are for the actual INT8 exports on the same 345 development queries. The unexpanded variant achieved better precision@20 and better first-result accuracy on the 174 reserved-family queries. The expanded candidate had higher overall first-result accuracy and more correct Chinese catalog names.

| Preceding pool | Development top-1 | Precision@20 | Reserved-family top-1 | Chinese name top-1 | English name top-1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Repeated older descriptions | 20.87% | 20.65% | 20.11% | 72.02% | 77.62% |
| Expanded descriptions | 22.61% | 19.97% | 18.97% | 73.17% | 77.61% |

The selected weights and graphs were locked before scoring the 463 withheld expressions. The test uses strict subject labels among 1,409,404 images. Some relevant subtypes have a separate label, and a matching subject alone cannot establish whether a modifier was understood.

| Frozen question pool | V2 correct | V3 correct | Gains | Losses | V2 precision@20 | V3 precision@20 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All expressions | 74/463 | 91/463 | 39 | 22 | 14.13% | 18.06% |
| No new augmentation for the family | 39/234 | 43/234 | 14 | 10 | 16.79% | 17.39% |

The paired first-result improvement was 3.67 percentage points, with a 95% interval of +0.44 to +6.96 points when resampling topic families. This interval does not measure variation from retraining with a new seed. There were 350 questions where neither version retrieved the target first. Most of the net gain occurred in families eligible for augmentation. The four extra correct results for entirely reserved families are modest evidence of transfer on this particular split. These estimates come from a single seed and a deliberately difficult test.

### What changed by query type

| New blind questions | V2 first result | V3 first result | V2 precision@20 | V3 precision@20 |
| --- | ---: | ---: | ---: | ---: |
| Chinese aliases | 12/52 | 17/52 | 26.25% | 29.90% |
| Regional vocabulary | 13/79 | 19/79 | 14.62% | 23.67% |
| English aliases | 10/86 | 15/86 | 9.07% | 11.80% |
| Informal English | 11/87 | 12/87 | 8.62% | 10.17% |
| Contextual descriptions | 6/82 | 9/82 | 9.33% | 12.62% |
| Game terminology | 22/77 | 19/77 | 22.40% | 25.97% |

In the game subset, five first results improved while eight regressed. More matching images in the first twenty did not translate into better first-result accuracy. The next experiment should evaluate early ranking and the relevance of the returned set separately, using fresh held-out game vocabulary.

### Retained capabilities

On the full gallery the exported INT8 model scored 73.17% exact first-result accuracy for Chinese subject names and 77.61% for English subject names. The prior model scored 68.07% and 77.69%, respectively. The earlier 419 expression checks improved from 38.90% to 42.00%, but the 131 public variants fell from 42 to 38 correct first results. Precision@20 on those public variants rose from 28.40% to 29.85%.

The eight known regression inputs from round two dropped from 8/8 to 4/8 exact first results. The first result for 番茄 was a pincushion. 西红柿 retrieved a cherry tomato, and 土豆 and `potato` retrieved baked potatoes. 马铃薯, `tomato`, 柿子 and 红薯 retrieved the requested exact label. Both Chinese tomato queries shifted toward pincushions before quantization. For 土豆 and `potato`, FP32 retrieved plain potatoes and the INT8 conversion shifted the top results to baked potatoes. These cases were not singled out for additional weighting in this round. On the earlier 48 subject combinations, overlap with the teacher at 20 fell from 31.56% to 28.96%.

| Independent caption retrieval | V2 INT8 top-1 / top-10 | V3 INT8 top-1 / top-10 |
| --- | ---: | ---: |
| English, 2,000 queries | 94.05% / 99.85% | 93.55% / 99.85% |
| Chinese, 500 queries | 84.80% / 99.20% | 86.40% / 99.40% |

Both languages rank the same 2,000 candidates. This evaluates paired-image retrieval. It is easier than full-gallery free-form search.

### Runtime

On the same Windows CPU, single-query native INT8 encoding with tokenization took 4.30 ms median and 5.29 ms p95 over 148 inputs. In headless Chrome, a single-threaded WASM worker took 87.15 ms median and 99.21 ms p95 over 144 warm encodings. All 24 tokenizer checks matched Python including attention masks. Minimum cosine against Python INT8 exceeded 0.99999995. Latency excludes downloading the graph, scanning the image index and drawing the results. The [round-three model card](../../hf/model/ROUND3.md) identifies the exact exports.

### External wording check

The [144 public requests](eval/wording-pairs.jsonl) were written before candidate selection and supplied to the evaluator only after the model and graph hashes were locked. Exact subject labels were scored for four different wordings per object. This diagnostic is deliberately difficult and includes expressions already present in historical data. The stricter subset removes matches to complete normalized strings and contiguous spans across the checked training inputs and older corpus.

| Requests | V2 correct first | V3 correct first |
| --- | ---: | ---: |
| All | 30/144 | 41/144 |
| No match to previous or current text, including fragments | 17/105 | 22/105 |
| Chinese | 23/72 | 24/72 |
| English | 7/72 | 17/72 |
| Everyday objects | 11/48 | 18/48 |
| Nature and produce | 15/48 | 15/48 |
| Game terms | 4/48 | 8/48 |

The language and domain rows partition the same 144 queries in different ways. Thirteen first results improved and two regressed. Mean precision@20 rose from 19.06% to 26.60%. The model retrieved the correct subject first for both Chinese queries on 5/36 subjects, up from 4/36, and both English queries on 3/36, up from 1/36. Neither model got all four forms correct on any subject. For instance, V3 finds a game controller for `gamepad` but a thimble for `joypad`. The new model also recovered `battery torch`, 补血草 and `mana regen herb`, but still put a camper van first for 娃娃車 and an electric motor first for `SMG`. The separate game subset here improved while the main blind game subset declined. There is no consistent win across gaming vocabulary.

Use this candidate alongside V2 for comparison. It improves Chinese catalog search and some unfamiliar expressions. The primary outstanding problems are consistency across alternate wordings, early ranking for visually similar objects and transfer to subjects outside the augmented families.
