# Pixel Atlas retrieval evaluation

## Caption retrieval

Given a frozen set of bilingual caption IDs, rank the corresponding images against each English caption and each Chinese translation. Report top-1 and top-10 recall of the exact paired image. All backends use the same candidate images and cosine ranking. The pilot's 2,000-caption development pool contains 266 images from official validation and 1,734 held out from official train.

For a final check separate from the development pool, obtain new translations for official validation IDs outside the development manifest. Freeze this test set and keep the query set and results out of model and recipe selection.

```sh
python "$P/data.py" --captions "$D/captions.json" --split "$D/split.npy" \
  --translations "$D"/baseline-*.jsonl "$D"/independent-*.jsonl \
  --independent-of "$W/dev.json" --size 2000 --translated-count 500 --output "$W/independent.json"
```

For the [evaluation command](../README.md#export-evaluate-and-run-inference), pass the two sets of translation shards, `--holdout "$W/independent.json"` and `--independent-of "$W/dev.json" --translated-count 500`. The sampler chooses 500 translated IDs and 1,500 additional untranslated images. Each of the 2,000 English queries and each of the 500 Chinese queries ranks all 2,000 candidates. The evaluator verifies the expected query count, official validation membership and disjointness from development IDs. Omit `--translated-count` from both commands to require a translation for every image. The translation text, caption IDs, and sprite rankings stay out of emitted reports. Keep the input shards and ID manifests local.

Caption recall rewards the designated sprite. Other sprites can also match a caption, and different IDs can have duplicate visual content. The independent split guarantees separation by dataset ID under the documented training procedure.

## Public short-query set

[`queries-zh.jsonl`](queries-zh.jsonl) contains 148 hand-written Simplified Chinese search queries paired with English references. Each line contains `id`, `zh`, `en`, and `category`. The eight categories are `broad` (20), `object` (25), `rare` (15), `color` (15), `phrase` (15), `style` (32), `slang` (16), and `scene` (10). The file contains only the query text and its labels.

The original query pairs are available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Credit Pixel Atlas when reusing them.

- **Overlap@20** is the fraction of the Chinese query's top 20 images that also appear in the teacher's English-reference top 20.
- **Relevance ratio** is the mean teacher-English cosine score of the Chinese query's top 20, divided by the mean score of the teacher-English reference's own top 20. Agreement is measured in the teacher's embedding space. A zero or numerically negligible denominator gives a missing ratio, and reports record how many ratios contributed to each mean. Negative scores and ratios are possible.
- The evaluator computes both metrics over the full supplied image index, reports per-category and overall means, and optionally reports per-query metrics with query IDs. Results use cosine top-k with author-vector row order as the tie-breaker. Use direct Chinese input to TinyCLIP as a baseline. The teacher's English reference compared with itself defines the agreement target.

Caption training uses translation shards. Short-phrase mining reads the query file to exclude exact matches. Common terms may also occur naturally in translated captions and their generated keywords. The public set was used in pilot development and measures agreement with an English teacher. It has no manually judged sprite relevance labels. For an additional short-query test, supply a separate UTF-8 JSONL file with `--queries` and keep its contents and metrics sealed until the model is selected.

## ONNX comparison

Use `--backend fp32 int8` on the same dataset, manifests and model bundle. The report includes file sizes, metric deltas, and warmed CPU median and p95 single-query latency including tokenization. Record the platform and runtime versions with any latency results. The default ONNX evaluation batch size is one. Keep it fixed when comparing exports because dynamic quantization can depend on batch composition.

## Exact subject and alternate-name checks

Run [audit_subjects.py](../audit_subjects.py) with a local export and the original, unsharded image vectors. This test only needs the ONNX runtime, tokenizer dependencies and NumPy. It submits each Chinese and English string directly to the encoder, with the model's configured prefix. No query expansion, label filter, spelling correction or ranking boost is applied. The retrieval step receives only the raw query embedding and image vectors. Labels are used for scoring after ranking.

```sh
python "$P/audit_subjects.py" --bundle "$W/granite-onnx" --precision int8 \
  --image-vectors "$D/vectors.npy" --objects "$D/objects.json" --split "$D/split.npy" \
  --all-subjects --output "$W/subject-audit.json"
```

The default runs the subjects covered by `variants-*.jsonl`. The flag `--all-subjects` adds all catalog names in both languages. The English key and Chinese display name come from the [public catalog](../../../src/i18n/messages/subjects.zh-CN.json). The public catalog can choose a different common name than a training shard. For example, it calls a tomato 西红柿. Test both 西红柿 and 番茄 and read both sets of results. Pass a different one-to-one JSON catalog with `--glossary` and corresponding JSONL cases with `--variants` to test another naming convention.

The three regression files contain 131 queries spanning 126 subjects, with 63 regional expressions, 43 synonyms, 13 traditional spellings and 12 colloquialisms. The intended sense of regional vocabulary follows the named subject. For example, 兩輪機車 refers to a motorcycle. Each variant uses the original English subject as `en`, a different Chinese expression as `zh`, one category, and a plausible confusable label as `foil`. The published cases are **regression tests**. They include known failure examples and do not establish unseen-query generalization. Keep additional blind cases separate, freeze them before training and check normalized overlap against every training stream. Report whether a held-out expression also occurs within longer training text. Test the final selected checkpoint only once on that blind set.

- `top1` counts a first result bearing the intended original label. `precision10` and `precision20` are fractions of results with that exact label. `miss20` means no such result appeared. For each subject the report records the number of available images and the original ID and label of the first result.
- `foil20` measures the fraction of the first twenty results with the specified confusable label. `canonical_foil20` computes the same fraction for the catalog name. Other irrelevant results count against precision as well.
- `overlap20` compares image IDs for the alternate wording and the Chinese catalog name. `both_top1` requires **both** queries to retrieve the intended label first. Two incorrect searches can have perfect overlap.
- Canonical summaries weight each subject equally. Variant summaries weight each tested expression equally. Labels are a strict proxy for relevance. A cherry tomato, a whole tomato and a bowl of tomato soup have three separate labels. Review representative images and distinguish related subtypes from wrong objects.

Run the same files and corpus revision for both models. Pass `--baseline "$W/subject-audit.json"` to the second run and use a different output path. The comparison checks input digests and pairs records by subject and case ID. It reports gains, losses, and unchanged correct and incorrect cases. Keep the original caption and short-query tests alongside this audit to detect English or compositional regressions.

## Wording pairs and overlap checks

[Wording pairs](wording-pairs.jsonl) has 36 subjects from everyday items, nature and games. Each gets two Chinese and two English requests. Topics include regional names, paraphrases and player terminology. These are challenging examples selected for diagnosis. For a comparison, count how often **both** expressions in a language retrieve the expected subject first and how often **all four** do. Matching each other on an incorrect label does not qualify.

```sh
python "$P/evaluate_wordings.py" --before /path/to/older/web --after /path/to/newer/web \
  --objects "$D/objects.json" --split "$D/split.npy" --image-vectors "$D/vectors.npy" \
  --output "$W/wording-report.json"
```

This reads the two INT8 exports and performs exact full-gallery ranking from unmodified queries. The requested subject is used only for scoring. A game nickname can have multiple senses. This test credits the intended source label only. Inspect failures before attributing them to the encoder.

### Separate seen terms from transfer

To compare only phrasings absent from the supplied data, add `--train "$W"/used-*.jsonl` to the wording evaluation. Supply the union of texts used by both encoders and their earlier checkpoints. The report preserves the original panel. It adds results for queries with no exact or substring match and for complete groups where every wording passes this filter. The latter still permits a different description of the same subject. Explicit family matches remain visible in the overlap report.

The paired comparison reports the change in top-1 accuracy and precision@20 as fractions. A gain or loss counts a query whose metric increased or decreased. Intervals use 5,000 paired bootstrap draws with replacement over subject families, keeping the same questions together for both models. Each draw weights queries equally. These intervals describe variation across sampled subjects and do not measure variation from retraining. A subset with fewer than two subjects has no interval.

The [phrase overlap checker](../check_phrases.py) uses only the Python standard library. Export the actual sampled training inputs to local JSONL, including replay, alternate forms and synthetic combinations. Include data from earlier rounds when evaluating a warm start. Check private test cases before training and keep all scores sealed until selection. For already published tests, distinguish regressions from generalization.

```sh
python "$P/check_phrases.py" --blind "$P/eval/wording-pairs.jsonl" \
  --train "$W"/used-*.jsonl > "$W/wording-overlap.json"
```

Each test row has an ID, category and text. Training rows can carry `text`, `en`, `zh` and `queries`. Optionally supply `family` on both sides. In the public wording set, the family is the original subject key. To claim a withheld synonym relationship, assign a common family ID to all relevant wordings and exclude it across every stream being compared. Missing family annotations cannot establish absence. A held-out phrase may contain words that occurred separately. This check cannot establish what was seen during base model pretraining.

The checker scans input records once. It reports exact matches, occurrences inside longer text, Unicode word boundaries and explicit family overlap separately. The counts can overlap. It folds Unicode compatibility, case, punctuation and whitespace. Chinese text may not use spaces between words, so inspect fragment evidence as well. A successful process exit means the check completed. Inspect the evidence counts before using the split.

## Same word in different contexts

The paired [English](senses-en.jsonl) and [Chinese](senses-zh.jsonl) cases ask whether context changes the ranking for a shared term. For example, an English bat can hang from the ceiling of a cave or hit a home run. A Chinese 手柄 can be a game controller or a pump handle. The Chinese set includes compound words sharing a character. A correct answer can therefore reflect compound recognition as well as word-sense disambiguation.

```sh
python "$P/evaluate_senses.py" --before /path/to/older/web --after /path/to/newer/web \
  --objects "$D/objects.json" --split "$D/split.npy" --image-vectors "$D/vectors.npy" \
  --output "$W/sense-report.json"
```

Each JSONL row has an opaque language-prefixed ID, a shared term, and two contexts. Each context supplies raw `text` and the acceptable English `subjects` for scoring. The two sets must be disjoint. Each query is encoded independently and ranked over the same full image bank. No target list or other context is supplied to the model.

- `both_correct` counts a pair only if each first result belongs to its own intended sense.
- `opposite_first` counts queries whose first result is from the other sense. Irrelevant results lower accuracy without necessarily being opposite-sense errors.
- `precision20` and `opposite20` measure the fraction of gallery results in the first twenty belonging to the requested and competing senses.
- `gained_pairs` and `lost_pairs` preserve regressions that a single average can obscure.

These public probes are diagnostic. Test generalization with fresh, sealed pairs, excluding related expressions and reporting any training overlap. Source labels can be incomplete, so inspect examples before judging whether an apparent error is a genuine misreading.

## Paired top-20 comparison

Use [compare_panel.py](../compare_panel.py) to score saved rankings for the same queries and gallery. The script reads a local UTF-8 JSONL file and requires no model or image vectors.

```sh
python "$P/compare_panel.py" --input "$W/panel.jsonl" \
  --draws 5000 --seed 20261219 --output "$W/panel-report.json"
```

Supply one row per query. Use nonblank strings for a unique `id`, a shared subject `family` and a `category`. Give `targets` a nonempty list of distinct accepted labels. Each of `before` and `after` must contain exactly 20 source labels in rank order. Keep repeated labels from different image slots. Matching is exact. Use opaque IDs and public category names because both appear in the report.

For N queries, `top1` is the fraction with an accepted first result, `precision20` is the number of accepted slots divided by 20N and `hit20` is the fraction with any accepted result in the first 20. The primary `score` is `0.4 × top1 + 0.4 × precision20 + 0.2 × hit20`.

The report includes the input SHA-256, overall and per-category summaries, and per-query changes in `delta_by_id`. Values are fractions. Each `delta` is after minus before. For each metric, `gained` and `lost` count queries with positive and negative changes.

The command shows the default bootstrap settings. Each draw resamples whole families with replacement, keeps the rankings paired and weights sampled queries equally. `delta_ci95` gives the 2.5th and 97.5th percentiles of the changes across draws. Groups with only one family omit the interval. Use a new output path or omit `--output` to print JSON to standard output.
