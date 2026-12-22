# Pixel Atlas text encoder training

Train a Chinese–English text encoder against the existing 256-dimensional Pixel Atlas image index. The recipe distills English and Chinese captions into the TinyCLIP text space and can align short Chinese queries directly with their corresponding image vectors.

[Earlier experiments](EXPERIMENTS.md) · [Third round](ROUND3.md) · [Fourth round](ROUND4.md) · [Evaluation protocol](eval/README.md) · [Initial model card](../../hf/model/README.md) · [Round 2 model card](../../hf/model/ROUND2.md) · [Round 3 model card](../../hf/model/ROUND3.md)
The [V5 research candidate](../../hf/model/ROUND5.md) fell short of the [Round 5 acceptance criteria](ROUND5.md), so we still recommend V3.

## Inputs

| Input | Format and source |
| --- | --- |
| Captions and official split | `captions.json` (an array of English strings) and `split.npy` (one 0 for train or 1 for validation per caption) from the same [Angais dataset ZIP](https://huggingface.co/datasets/Angais/pixel-art-atlas-1.4m). The original zero-based dataset row is the caption ID. |
| Fixed image vectors | The original 256-dimensional floating-point `vectors.npy` from [Tom Aarsen's Pixel Art Atlas Search](https://huggingface.co/spaces/tomaarsen/pixel-art-atlas-search). Its rows are all official train IDs in ascending order, followed by all official validation IDs in ascending order. See the [author's license clarification](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt/discussions/1). |
| Bilingual captions | Supply one or more UTF-8 JSONL shards. Each row has an integer `id`, exact original `en`, a nonempty `zh`, and an optional array of Chinese `queries`. Identical duplicates across shards are accepted and conflicting translations stop the run. |
| Teacher snapshot | Local [TinyCLIP-39M-PixelArt-Text](https://huggingface.co/tomaarsen/TinyCLIP-39M-PixelArt-Text) snapshot with tokenizer, CLIP text config, `model.safetensors`, and `1_Dense/model.safetensors`. |
| Student snapshot | One local snapshot listed below, with its Hugging Face tokenizer, encoder config, and safetensors weights. |

| `--model` | Upstream snapshot | Pooling | Text prefix |
| --- | --- | --- | --- |
| `granite` | [Granite Embedding 97M Multilingual R2](https://huggingface.co/ibm-granite/granite-embedding-97m-multilingual-r2) | CLS | Empty |
| `e5` | [Multilingual E5 Small](https://huggingface.co/intfloat/multilingual-e5-small) | Masked mean | `query: ` |
| `minilm` | [Paraphrase Multilingual MiniLM L12 v2](https://huggingface.co/sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2) | Masked mean | Empty |

The code loads only local snapshots. Supply versioned copies of the dataset, image vectors, translations, and models to reproduce a particular run. The pilot's translation shards and checkpoints are outside this source tree. A run with your own translations reproduces the procedure. See the experiment record for the pilot's input counts and candidate revisions.

## Run the pipeline

Use Python 3.12 for the full toolchain and select a PyTorch build that matches your hardware. Install `requirements.txt` into an environment of your choice. Add `requirements-onnx.txt` for export and ONNX evaluation. The commands below use a POSIX shell from the repository root. Put model snapshots, dataset inputs, and generated artifacts under a local working directory.

```sh
export PYTHONDONTWRITEBYTECODE=1 HF_HUB_OFFLINE=1 TOKENIZERS_PARALLELISM=false
P=pipeline/training
W=.local/atlas-training
D="$W/data"
T="$W/models/teacher"
B="$W/models/granite"
```

### Freeze the development split

Create the manifest once, using only the translation shards available at the start of the experiment.

```sh
python "$P/data.py" --captions "$D/captions.json" --split "$D/split.npy" \
  --translations "$D"/baseline-*.jsonl --size 2000 --output "$W/dev.json"
```

The seed defaults to 20261211. The sampler takes translated official validation IDs first and fills any shortage from translated official train IDs. Keep the resulting manifest with the experiment. If you already have a validated manifest for the same dataset revision, pass it directly as `--holdout`.

When adding translation shards, include them in the next training command and keep using the same manifest. All official validation IDs and all frozen development IDs are excluded from both training streams. Newly translated IDs leave the English-only sampling pool, which is rebuilt without replacement using seed 20261207. The resulting English-only membership can change with the eligible pool. Existing translated rows must remain consistent across shards. This split protects source image IDs. Different IDs can still contain near-duplicate captions or sprites.

### Encode teacher targets

```sh
python "$P/encode_teacher.py" --captions "$D/captions.json" \
  --teacher-model "$T" --output "$W/teacher-en.npy" --device auto
```

The teacher applies CLIP text pooling, the learned 512 × 512 projection, L2 normalization, truncation to the first 256 components, and a second L2 normalization. Targets are stored as FP16 in original caption ID order. Use `--precision bf16` on supported CUDA hardware to match the pilot's teacher encoding precision.

### Train and resume

```sh
python "$P/train_student.py" --captions "$D/captions.json" --split "$D/split.npy" \
  --translations "$D"/baseline-*.jsonl \
  --holdout "$W/dev.json" --image-vectors "$D/vectors.npy" --teacher-vectors "$W/teacher-en.npy" \
  --model granite --base-model "$B" --output "$W/granite-control" \
  --mse-scale 256 --lambda 0 --epochs 3 --english-count 200000 --repeat-order \
  --batch 32 --device cuda --precision bf16
```

This example trains the three-epoch distillation control selected for continuation. Use a separate output directory for each comparison. For scaled joint training set `--lambda 0.1`. For the original joint trial use `--mse-scale 1 --lambda 0.1 --epochs 1`. Use `--device cpu --precision fp32` for a small local smoke test. Reduce `--english-count` if you have fewer eligible captions. Keep the batch size constant when comparing recipes, since it sets the number of contrastive negatives.

The student uses a bias-free 256-dimensional projection and L2 normalization. The loss is `mse_scale × (MSE_en + MSE_zh) + lambda × InfoNCE`, using a per-component mean for MSE. English-only batches use just English MSE. In bilingual batches, every nonempty short query points to its own sprite, with other images in that batch supplying negatives. The default temperature is 0.05. Raw and weighted loss components are logged to stdout.

The run directory records input hashes and training options in `run.json`, development caption recall in `epoch-*.json`, intermediate weights in `epoch-*.safetensors`, the latest optimizer/model/RNG state in `checkpoint.pt`, and the final weights in `student.safetensors`. Use a fresh run directory for each experiment. Repeat the command with `--resume` to continue from the latest saved step. `--checkpoint-every` defaults to 500 updates and there is a checkpoint at every epoch boundary. Keep the data, options, device, environment, and planned epoch count fixed for a resume. Run one process per output directory. Numerical results can vary with hardware and software versions.

### Production continuation

Start a new experiment from the previous student's `student.safetensors`. Use the matching student architecture and tokenizer snapshot, a new output directory, and an explicitly chosen low learning rate. The selected continuation uses one epoch at a peak learning rate of `6e-6` and starts AdamW, the learning-rate schedule and the random seed afresh. Keep the frozen development manifest when adding translation shards.

```sh
python "$P/train_student.py" --captions "$D/captions.json" --split "$D/split.npy" \
  --translations "$D"/baseline-*.jsonl \
  --holdout "$W/dev.json" --image-vectors "$D/vectors.npy" --teacher-vectors "$W/teacher-en.npy" \
  --model granite --base-model "$B" --output "$W/granite-continuation" \
  --init-checkpoint "$W/granite-control/student.safetensors" --lr 6e-6 \
  --mse-scale 256 --lambda 0 --epochs 1 --english-count 200000 \
  --batch 32 --device cuda --precision bf16 --repeat-order \
  --anchor-objects "$D/objects.json" --anchor-teacher-model "$T"
```

`--repeat-order` reproduces the Windows comparison's fixed training order. Every epoch has the same membership, within-batch order and batch sequence as epoch one, including anchor batches when enabled. Dropout and the learning-rate schedule advance across updates. By default, each epoch shuffles with `seed + epoch_index`, where the index starts at zero.

For short-query distillation, `--anchor-objects` takes the original ZIP's `objects.json` aligned to `captions.json`. `--anchor-teacher-model` takes the local teacher snapshot. The default glossary is [`src/i18n/messages/subjects.zh-CN.json`](../../src/i18n/messages/subjects.zh-CN.json). Use `--anchor-glossary` for another UTF-8 JSON object mapping source subjects to Chinese names. Omit the anchor options for a caption-only comparison.

Subject-only pairs come from glossary entries represented in either training stream. Modifier evidence comes from bilingual training IDs. The miner looks for up to two English words before the source subject near the start of the caption, and up to six Han characters before the canonical Chinese subject in the translation or one of its short queries. It removes an initial English article and trims a final `的` from the Chinese prefix. Each bilingual modifier must occur with at least eight distinct source subjects. Modified pairs use the observed subjects and the original glossary labels. The development IDs and official validation rows are ineligible. Exact matches to their English captions and available Chinese translations are blocked in the anchor set as well. Exact English or Chinese matches to the [public short-query set](eval/queries-zh.jsonl) are excluded from prefixes and emitted pairs after case and whitespace normalization. Repeat `--anchor-challenge FILE` to exclude terms from additional public UTF-8 JSONL files with `en` and `zh` strings. Common words can still occur within longer training text.

The measured continuation also used 400 additional compositional pairs and held out 100. To include your own equivalents, add `--anchor-extra "$D/compositions-train.jsonl" --anchor-challenge "$D/compositions-test.jsonl"`. Supply one JSON object with `en` and `zh` strings per line. The loader removes duplicate pairs, rejects training phrases overlapping blocked terms in either language and records the file hashes for resume. The example above uses only mined pairs. The public glossary is independently translated. Use the same glossary and extra inputs as your original run when comparing checkpoints.

The teacher encodes the English side of each anchor once at the selected precision. Each epoch mixes one pass over the anchors into the caption batches. Both anchor languages regress to the same English teacher vector with `mse_scale × (MSE_en + MSE_zh)`. The anchors use no image vectors or contrastive loss and their updates count toward warmup and decay. The run saves the ordered pairs in `anchors.json` and their aligned vectors in `anchor-targets.npy`.

To recover an interrupted continuation, use the same command and output directory, replacing `--init-checkpoint PATH` with `--resume`. The original initialization file is optional on disk after the run starts. The saved checkpoint carries its hash and restores the current weights, optimizer, random state and update position. Leave the planned epoch count, order flag, training inputs and anchor options fixed. The resume checks the saved anchor artifacts and reuses their vectors.

### Export, evaluate, and run inference

```sh
python "$P/export_onnx.py" --model granite --base-model "$B" \
  --checkpoint "$W/granite-continuation/student.safetensors" --output "$W/granite-onnx"

python "$P/evaluate.py" --captions "$D/captions.json" --split "$D/split.npy" \
  --translations "$D"/baseline-*.jsonl --holdout "$W/dev.json" \
  --image-vectors "$D/vectors.npy" --teacher-model "$T" \
  --backend teacher torch fp32 int8 --model granite --base-model "$B" \
  --checkpoint "$W/granite-continuation/student.safetensors" --bundle "$W/granite-onnx" \
  --output "$W/granite-evaluation.json"

python "$P/infer.py" --bundle "$W/granite-onnx" --precision int8 \
  '蓝色史莱姆' 'glowing mushroom'
```

The inference command runs the supplied artifact and returns two real embeddings. The deployment bundle contains `model.int8.onnx`, `tokenizer.json`, `tokenizer_config.json`, `config.json`, and `model.json`. Export also saves `model.fp32.onnx` for comparison. The graph accepts `input_ids` and `attention_mask` as INT64 arrays of shape `[batch, 64]` and returns normalized float32 `embedding` of shape `[batch, 256]`. Read `model.json` for the text prefix and apply it once before tokenization. Right-pad and truncate to 64 tokens, including special tokens. Use cosine similarity against the original image index. The default weight-only exporter stores each token embedding row and each linear output channel with a separate INT8 scale. It reconstructs only the requested token rows and uses floating-point activations. The alternative `--quantization dynamic` uses [ONNX Runtime dynamic quantization](https://onnxruntime.ai/docs/performance/model-optimizations/quantization.html). Check the short-query metrics after each conversion.

### Browser parity check

After `npm run build`, use the exported bundle to compare Python with the actual Web Worker in a locally installed Chromium. The comparison reads only the specified model files and serves them to the test browser locally.

```sh
python "$P/infer.py" --bundle "$W/granite-onnx" --precision int8 'glowing mushroom' '蓝色史莱姆' > "$W/expected.json"
node scripts/test-encoder.mjs "$W/granite-onnx" "$W/expected.json" int8
```

Use the corresponding `fp32` option for both commands to compare the full-precision model. The smoke check uses one English and one Chinese input. For INT8 it also checks CLI parity. A local build with the semantic assets exercises the file picker, incomplete bundle handling, reranking and unloading. Check longer queries, slang and multiple styles on the full gallery before choosing a release.
