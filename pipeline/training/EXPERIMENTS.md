# Bilingual training experiments

## Completed pilot

The pilot encoded 1,409,404 English captions using TinyCLIP BF16 inference and stored FP16 teacher targets. Of 100,000 machine-translated captions, 2,000 were frozen for development, leaving 98,000 bilingual examples. Another 200,000 untranslated official-train captions supplied English-only distillation. The translations passed structural checks against the source IDs. A full translation quality review is pending.

The pilot used [Angais dataset revision `bf78f8c`](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m/tree/bf78f8c8cbafa6d07718111a94d41e2dd79ddaa7), [TinyCLIP text revision `c9faeba`](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt-Text/tree/c9faeba8b26650304fd34cf415af6f3a7e3d599e), and the published image vectors at `hf://buckets/tomaarsen/pixel-art-atlas-search/releases/7a1c55caa260da264369fd4fe63da5c6a40614dd4ce72bad3e1395173439118a/vectors.npy`. Its training environment used Python 3.12.8, PyTorch 2.15.0 with CUDA 13.4, and Transformers 5.22.2.

| Candidate | Upstream revision | Weight size | Upstream license |
| --- | --- | ---: | --- |
| [Granite 97M multilingual R2](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2) | `d0638e6c9b1f30388df3fd3187951b547c422883` | 185.86 MiB | Apache-2.0 |
| [Multilingual E5 Small](https://huggingface.co/intfloat/multilingual-e5-small) | `614241f622f53c4eeff9890bdc4f31cfecc418b3` | 448.84 MiB | MIT |
| [Paraphrase Multilingual MiniLM L12 v2](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2) | `e8f8c211226b894fcb81acc59f3b34ba3efd5f42` | 448.84 MiB | Apache-2.0 |

Granite ran for one epoch using MSE scale 1, λ = 0.1, temperature 0.05, batch size 32, AdamW with learning rate 2e-5, and a 10% linear warmup followed by linear decay. The CUDA BF16 pilot took 9,313 updates and 12.21 minutes on a laptop RTX 4070, with 2,098 MiB peak reserved CUDA memory. Measurements are from that pilot run and depend on the environment.

| Encoder | English top-1 / top-10 | Chinese top-1 / top-10 | Short-query overlap@20 / relevance ratio |
| --- | ---: | ---: | ---: |
| TinyCLIP teacher | 93.55% / 100.00% | 0.15% / 0.80% | 0.57% / 0.0654 |
| Granite joint pilot | 32.35% / 76.85% | 44.30% / 88.65% | 4.97% / 0.7304 |
| Granite A · distillation only | 85.65% / 99.50% | 68.15% / 95.35% | 14.59% / 0.7814 |
| Granite B · scaled joint, epoch 1 | 88.30% / 99.50% | 72.20% / 96.85% | 13.41% / 0.7971 |
| Granite B · scaled joint, epoch 2 | 91.50% / 99.90% | 82.20% / 99.00% | 18.55% / 0.8292 |
| Granite B · scaled joint, epoch 3 | 91.90% / 99.95% | 84.70% / 99.20% | 20.27% / 0.8299 |
| E5 · epoch 1 | 73.20% / 97.20% | 53.60% / 90.80% | 9.53% / 0.7296 |
| E5 · epoch 2 | 85.80% / 99.35% | 67.15% / 95.25% | 13.07% / 0.7834 |
| E5 · epoch 3 | 87.35% / 99.55% | 69.75% / 95.95% | 13.55% / 0.7909 |
| MiniLM · epoch 1 | 84.55% / 99.15% | 70.75% / 96.00% | 14.29% / 0.8070 |
| MiniLM · epoch 2 | 89.95% / 99.90% | 78.90% / 97.65% | 18.55% / 0.8405 |
| MiniLM · epoch 3 | 90.95% / 99.90% | 80.35% / 97.95% | 19.56% / 0.8483 |
| Granite matched control · epoch 1 | 88.45% / 99.55% | 70.55% / 96.05% | 14.73% / 0.7922 |
| Granite matched control · epoch 2 | 91.25% / 99.85% | 82.25% / 98.60% | 20.68% / 0.8352 |
| Granite matched control · epoch 3 | 92.15% / 99.95% | 85.05% / 99.15% | 24.02% / 0.8427 |
| Granite · formal continuation | 92.25% / 99.95% | 86.15% / 99.30% | 26.86% / 0.8572 |
| Granite · formal INT8 | 91.75% / 99.95% | 85.75% / 99.25% | 26.96% / 0.8580 |

| Query category | Teacher, direct Chinese | Granite joint pilot |
| --- | ---: | ---: |
| Broad | 3.00% / 0.1545 | 1.50% / 0.7362 |
| Object | 0.00% / 0.0289 | 5.00% / 0.8750 |
| Rare | 0.00% / −0.0308 | 2.00% / 0.7067 |
| Color | 0.00% / 0.0388 | 13.67% / 0.8531 |
| Phrase | 0.00% / 0.0074 | 11.00% / 0.8147 |
| Style | 0.00% / 0.0399 | 3.59% / 0.6529 |
| Slang | 1.56% / 0.2515 | 2.19% / 0.5663 |
| Scene | 0.00% / 0.0331 | 3.00% / 0.5930 |

Caption retrieval used the 2,000-image development pool. Short-query evaluation used all 1,409,404 images. The pilot stopped after English top-1 fell by 61.20 percentage points. Dimension-averaged MSE may have contributed to the gap by making the weighted contrastive term much larger. The completed run cannot isolate that effect.

## Selection and final tuning

| Run | Model | MSE scale | λ | Epochs | Status |
| --- | --- | ---: | ---: | ---: | --- |
| Original joint | Granite | 1 | 0.1 | 1 | Completed |
| Distillation only | Granite | 1 | 0 | 1 | Completed |
| Scaled joint | Granite | 256 | 0.1 | 3 | Completed |
| Same-recipe candidates | E5 and MiniLM | 256 | 0.1 | 3 | Completed |
| Matched ablation | Granite | 256 | 0 | 3 | Completed |

These runs shared a frozen development set, identical caption batches, a 32-image batch size, and the same image targets. Use the [training commands](README.md) with `--repeat-order` to repeat the batch order across epochs. Selection prioritized the number of caption thresholds met (85% English top-1, 70% Chinese top-1 and 90% Chinese top-10), then the sum of shortfalls, the sum of these three scores and finally short-query relevance. The same-recipe comparison favored Granite. MiniLM had the highest short-query teacher-agreement ratio. This ratio alone does not measure user preference.

The original pilot and the scaled diagnostic differ in loss scaling and training schedule. The matched three-epoch comparison isolated the contrastive term. Removing it improved English top-1 by 0.25 points, Chinese top-1 by 0.35 points and short-query overlap by 3.75 points. Chinese top-10 fell by 0.05 points. These differences describe one development set and seed.

The final continuation started from the three-epoch Granite control with a fresh optimizer, peak learning rate 6e-6, scaled bilingual MSE, and no contrastive term. It used short parallel strings derived from the training corpus and a separate set of 400 compositional phrases. A further 100 compositional phrases were held out. These generated phrases do not increase the number of translated source captions.

## Independent caption retrieval

The selected encoder was frozen before running the independent evaluation. The candidate pool contains 2,000 images from the original validation split outside the development set. English recall uses 2,000 queries and Chinese recall uses 500 translated queries against those same 2,000 images. These paired-caption tests measure retrieval of one designated sprite. They do not estimate the probability that a free-form query will find a useful sprite among 1.4 million candidates.

| Export | English top-1 / top-10 | Chinese top-1 / top-10 |
| --- | ---: | ---: |
| FP32 | 94.00% / 99.85% | 85.20% / 99.20% |
| INT8 | 94.25% / 99.85% | 85.40% / 99.20% |

On the development set, weight-only INT8 reduced English top-1 by 0.50 percentage points and Chinese top-1 by 0.40 points. In a separate 48-query test of subjects combined with scenes or styles, the subject-and-style subset lost 2.29 percentage points of top-20 overlap with the teacher after quantization. The small positive changes on the independent set do not establish an accuracy advantage. Native CPU inference with tokenization took 4.21 ms median and 5.22 ms p95 for the quantized model on the evaluation laptop. These timings exclude image search and rendering.

On the same Windows laptop in headless Chrome, a single-threaded Web Worker running ONNX Runtime Web 1.31.1 (WASM) and Hugging Face Tokenizers 0.2.0 took 91.70 ms median and 103.55 ms p95 over 96 warm encodings. Token IDs and attention masks matched Python for all 16 test inputs, including mixed-language text and truncation. Minimum cosine against the Python INT8 output exceeded 0.9999999. Browser latency excludes model download, index lookup and rendering.

The image bank is unchanged. On 148 Chinese development queries over 1,409,404 images, the INT8 model shared 26.96% of top-20 results with the English reference and achieved a teacher relevance ratio of 0.8580. Color phrases were easier (64.33% overlap), with much lower overlap for slang (9.38%) and scenes (8.00%). The teacher-agreement scores use the English reference embedding, not independent human judgments.

## Full-gallery subject audit

Before the second training round, we evaluated the first Granite INT8 release candidate directly on every original subject. Each of the 6,194 English names and its Chinese counterpart retrieves images from all 1,409,404 fixed vectors. No inference-time dictionary or label filter is applied. The first result is correct only if its original subject matches the target exactly. Precision is the fraction of the first 10 or 20 images with that subject, averaged equally over subjects.

| Raw query language | First label correct | Precision@10 | Precision@20 |
| --- | ---: | ---: | ---: |
| English | 75.75% | 73.41% | 72.09% |
| Chinese | 62.12% | 59.93% | 58.55% |

The first results in English and Chinese shared a label for 59.56% of subjects. Shared labels can be incorrect. The training catalog had 6,073 unique Chinese names, with 108 names shared by 229 subjects. The counts below separate those collisions. The [public evaluation catalog](eval/README.md#exact-subject-and-alternate-name-checks) was translated independently and has distinct display names. Its scores can differ.

| First-result diagnostic | Subjects |
| --- | ---: |
| Both languages retrieve the target | 3,301 |
| Only Chinese misses | 1,255 |
| Only English misses | 490 |
| Both miss but the English teacher hits | 506 |
| Both miss and the teacher also misses | 413 |
| Ambiguous Chinese label, excluded from the five groups above | 229 |

All subjects have translated training examples. The choice of words still varies considerably. The translated descriptions contained 番茄 in 147 rows and 土豆 in 174, compared with zero for 西红柿 and one for 马铃薯. These are substring matches across descriptions. The counts exclude generated keyword fields. Multiple descriptions of the same object can all use the same expression.

Known regressions include 西红柿 returning 20 persimmons in its first 20 results and 马铃薯 putting an inn bed marker first. For 土豆, only 3 of the first 20 were labeled exactly `potato`, compared with 14 for `potato` in English. A baked potato or mashed potatoes are related results outside that strict label. These queries are development examples. Keep their results separate from tests of unfamiliar expressions.

## Second round · variation in everyday search terms

The objective is to improve the text encoder itself. A raw input goes through the tokenizer and encoder, followed by cosine ranking over the same gallery. All aliases, label information and image prototypes used for learning are confined to training. The original encoder and its five-file export are retained for comparison.

### Data and evaluation

- **Source captions.** Add 1,000 newly translated English captions from 1,000 different training subjects, each previously represented by only 1–11 bilingual rows. Retain the original 98,000 bilingual training pairs and 200,000 English-only pool for replay. The 2,000 development translations and the separate 500 independent Chinese queries stay outside training.
- **Search expressions.** After review and de-duplication, retain 1,042 authored short queries (980 alternate terms and 62 combinations) and 3,864 script conversions. The full treatment also samples 5,600 combinations of alternate wordings with observed modifiers. These expressions do not count as newly translated images.
- **Development.** Freeze 419 queries. Of these, 250 are automatic script conversions, 159 are authored variants and 10 are combinations. The old INT8 export scores 21.48% exact subject top-1 overall and 17.61% on the 159 authored variants. The difficult terms were deliberately selected. Those figures do not estimate the success rate across all user traffic.
- **Final test.** Reserve 238 separately authored expressions across 206 subjects, including 33 Chinese aliases, 35 English aliases, 35 traditional forms, 35 gaming terms, 40 confusables and 60 combinations. Exclude exact normalized matches to previously used expressions and block the retained questions in the added streams. Matching uses NFKC, case folding and alphanumeric characters. This holds out expressions, not all underlying concepts or individual morphemes. A correct subject alone cannot establish that a modifier was understood.

### Training design

All arms start from the same selected Granite checkpoint. Run 2,800 AdamW updates with batch size 48, seed 20261218, 10% linear warmup, linear decay from a peak learning rate of 7e-6, gradient norm clipping at 1.0 and BF16 autocast. Each step minimizes 256 times the mean squared error over normalized 256-dimensional outputs and targets. The image index stays fixed.

Build each subject's prototype by averaging normalized image vectors from permitted training IDs and normalizing again. There are 299,000 eligible source IDs across the original training streams and new captions. Exclude all development and official validation IDs. The main short-term target normalizes a mixture of 68% English teacher embedding and 32% subject prototype. A separate, known-confusion group reverses the weights for tomato, cherry tomato, persimmon, potato, sweet potato, yam and taro root. The sampler upweights those canonical subjects and known failures. This makes the user-reported examples supervised regression checks. Gains on them should be read separately from unseen-expression performance.

The first 24 examples in each step are identical across arms, with nine original English captions, eight translated captions, six short terms and one style combination. The second half varies by arm.

| Arm | Remaining 24 examples per step |
| --- | --- |
| Replay | Another draw from the same four original streams |
| Quarter | Same new stream sizes as Full, with the pool restricted to about one quarter of subjects, including the known confusions |
| Full | Five English and five Chinese subject names, four authored variants, three script variants, one authored combination, two derived combinations, two new English captions and two new Chinese captions |
| Full without new captions | Keep the first 44 slots and prototypes fixed. Replace the four new caption slots with old captions in matching languages. This diagnostic does not participate in model selection. |

The quarter and full arms compare coverage at a fixed update budget. The last comparison tests the marginal effect of replaying the new caption **pairs** given the same subject prototypes. It cannot isolate the Chinese side alone or estimate the gain from translating the entire gallery. The [public alternate-name checks](eval/README.md#exact-subject-and-alternate-name-checks) are a separate regression suite.

### Matched development results

The following are full-precision model checks before the final correction and export. The 419-query set includes script variants and combinations. The 159-query column excludes the 250 automatically converted spellings and the 10 combinations.

| 2,800-step arm | English label top-1 | Chinese label top-1 | Chinese precision@20 | 419 queries top-1 | 159 variants top-1 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Replay | 76.17% | 65.21% | 62.01% | 21.96% | 16.98% |
| Quarter | 77.64% | 65.08% | 62.35% | 30.31% | 19.50% |
| Full | 77.49% | 67.08% | 63.39% | 33.17% | 23.27% |
| Full without new captions (diagnostic) | 77.72% | 67.19% | 63.18% | 33.41% | 22.01% |

In the final pair of arms, 123,200 sample positions matched exactly and 11,200 caption positions differed. On the 1,000 subjects that received one new translation each, Chinese label top-1 rose from 38.50% to 40.80% (52 gains and 29 losses), precision@10 from 35.43% to 38.09%, and precision@20 from 34.44% to 37.08%. The change in Chinese top-1 across all subjects was −0.11 percentage points. The broader expression set changed by −0.24 points. These single-seed results favor targeting underrepresented subjects. They do not show that translating every remaining image will improve alternate-name retrieval.

The first three arms also expose why the known errors need separate reporting. Replay moved 西红柿 to a tomato but retrieved zero potatoes for 马铃薯 in the first 20. Quarter got all eight known first results right, with 234 direct exposures to 西红柿 and 235 to 马铃薯. Full had only 85 and 83 exposures respectively, and did better on the 419 development expressions. Its English query `tomato` put a tomato-shaped pincushion first in both FP32 and INT8. The controlled comparison ends here. Any subsequent refinement uses a separate update budget.

### Refinement and locked evaluation

A 2,200-step continuation from Full used a peak learning rate of 4e-6 and adjusted targets with visually confusing training images. For 228 paired simplified/traditional tokens found in training spellings, each variant embedding started 80% of the way toward its simplified counterpart. Another 1,100 prompt positions emphasized the seven focus subjects. Its development top-1 rose to 38.90% on the 419 expressions, but the English tomato still retrieved a pincushion in INT8. A final shared 256-dimensional linear transform was fitted on 83 prompts for seven known subjects and training-only image distractors. Other prompts constrained the amount of change. The transform was folded into the output projection, with no runtime string checks or label-based reranking. The resulting FP32 model retrieved one fewer correct development expression (38.66%), and the exported INT8 model passed all eight known first-result checks. The weights and quantization were then frozen.

For the 238 withheld queries the new export gained 18 correct first results and lost 6. The first result matched the requested subject in 62 cases, up from 50. Mean precision@20 rose from 22.61% to 26.41%. The exact first-result counts are below.

| Withheld group | Initial INT8 | Second INT8 |
| --- | ---: | ---: |
| Chinese aliases | 7 / 33 | 8 / 33 |
| English aliases | 2 / 35 | 1 / 35 |
| Traditional forms | 3 / 35 | 6 / 35 |
| Gaming terms | 9 / 35 | 11 / 35 |
| Confusable subjects | 11 / 40 | 14 / 40 |
| Combinations | 18 / 60 | 22 / 60 |
| Total | 50 / 238 | 62 / 238 |

The [131 public variants](eval/README.md#exact-subject-and-alternate-name-checks) were scored separately after selection. Alternate wording top-1 rose from 11/131 to 42/131, with 32 gains and one loss. Both expressions retrieved the correct subject first in 36 pairs, up from nine. Among 34 alternate expressions occurring in the new training plan, correct first results rose from 5 to 27. Among the 97 without a direct match, they rose from 6 to 15. The sole first-result regression, 切菜用的案板, changed from a cutting board to green beans. These published diagnostics overlap with known issues and have a different difficulty distribution from the blind test.

The large gains on known queries and smaller gains on held-out aliases highlight a remaining generalization gap. Future comparisons should retain the gallery and measure genuinely new paraphrases, including regional and English terms. Avoid tuning to the disclosed test cases.

### Final INT8 comparison

On all 6,194 subjects, English first-result label accuracy rose from 75.75% to 77.69% (379 gains, 259 losses). Chinese rose from 62.12% to 68.07% (717 gains, 349 losses). Chinese precision@20 rose from 58.55% to 64.27%. Agreement between English and Chinese first-result labels rose from 59.56% to 65.60%. On the 419 development expressions INT8 rose from 21.48% to 38.90%. On the 234 blind queries for which the normalized expression never appeared even as a continuous substring of the checked training text, first-result accuracy rose from 20.94% to 26.07%.

| Known query | Exact target label | Initial top 20 | Round 2 top 20 |
| --- | --- | ---: | ---: |
| 番茄 | tomato | 11 | 14 |
| 西红柿 | tomato | 0 | 15 |
| tomato | tomato | 9 | 14 |
| 柿子 | persimmon | 20 | 20 |
| 土豆 | potato | 3 | 20 |
| 马铃薯 | potato | 0 | 20 |
| potato | potato | 14 | 20 |
| 红薯 | sweet potato | 20 | 20 |

The new export puts the intended label first for all eight known queries. The remaining five results for 西红柿 were labeled cherry tomato. It also corrects 包菜, 芭樂, 知了 and 急救藥箱, and changes 热气球 from a bunch of balloons to a hot-air balloon. Some everyday words remain difficult. The first result for 脚踏车 changes from a limousine to a tricycle, 大猩猩 still retrieves an orangutan, and 雪人 still retrieves a snow golem. A label-only metric cannot resolve all such cases.

The independent caption test used the same 2,000 images, 2,000 English queries and 500 Chinese queries as the initial export. English INT8 top-1 changed from 94.25% to 94.05% and Chinese from 85.40% to 84.80%. Both top-10 rates stayed unchanged at 99.85% and 99.20%. The new export is a candidate for comparative testing. Retain the initial export for caption-oriented workflows. See the [second-round card](../../hf/model/ROUND2.md) for graph hashes and browser checks.
