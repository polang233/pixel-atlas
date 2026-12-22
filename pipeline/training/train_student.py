"""Train a 256-dimensional student on frozen bilingual and English-only partitions."""

import argparse
import hashlib
import math
from pathlib import Path
from time import perf_counter

import numpy as np
import torch
from safetensors.torch import load_file, save_file
from torch.nn import functional as F
from torch.nn.attention import SDPBackend, sdpa_kernel

from anchors import DEFAULT_GLOSSARY, PUBLIC_QUERIES, mine_anchors
from data import (
    ENGLISH_SEED, HOLDOUT_SEED, Corpus, add_corpus_args, load_vectors,
    nonnegative_int, positive_int, read_json, write_json,
)
from models import (
    MAX_LENGTH, STUDENTS, Student, Teacher, autocast, encode_student, local_tokenizer, resolve_device,
    tokenize, unit_vectors,
)
from retrieval import caption_metrics


def schedule(bilingual, english, batch_size, seed, epoch, anchor_count=0, *, repeat_order=False):
    rng = np.random.default_rng(seed if repeat_order else seed + epoch)
    batches = []
    partitions = [("bilingual", bilingual), ("english", english)]
    if anchor_count:
        partitions.append(("anchor", np.arange(anchor_count)))
    for kind, partition in partitions:
        ids = rng.permutation(partition)
        batches.extend((kind, ids[i:i + batch_size]) for i in range(0, len(ids), batch_size))
    rng.shuffle(batches)
    return batches


def train_batch(model, optimizer, tokenizer, corpus, targets, images, ids, kind, args, device,
                anchor_pairs=(), anchor_targets=None):
    def forward(texts):
        tokens = tokenize(tokenizer, texts, model.prefix, MAX_LENGTH).to(device)
        with autocast(device, args.precision):
            return model(**tokens)

    optimizer.zero_grad(set_to_none=True)
    records = None
    zh_texts = None
    if kind == "anchor":
        en_texts, zh_texts = zip(*(anchor_pairs[idx] for idx in ids))
        target = unit_vectors(anchor_targets[ids], device)
    else:
        en_texts = [corpus.captions[idx] for idx in ids]
        target = unit_vectors(targets[ids], device)
        if kind == "bilingual":
            records = [corpus.translations[idx] for idx in ids]
            zh_texts = [record["zh"] for record in records]
    en = F.mse_loss(forward(en_texts), target)
    (args.mse_scale * en).backward()
    zh = target.new_zeros(())
    nce = target.new_zeros(())
    if zh_texts is not None:
        zh = F.mse_loss(forward(zh_texts), target)
        (args.mse_scale * zh).backward()
    if records is not None and args.weight and len(ids) > 1:
        texts, positives = [], []
        for index, record in enumerate(records):
            texts.extend(record["queries"])
            positives.extend([index] * len(record["queries"]))
        if texts:
            image_features = unit_vectors(images[corpus.image_row[ids]], device)
            logits = (forward(texts) @ image_features.T) / args.temperature
            nce = F.cross_entropy(logits, torch.tensor(positives, dtype=torch.long, device=device))
            (args.weight * nce).backward()
    values = torch.stack((en.detach(), zh.detach(), nce.detach())).tolist()
    if not all(math.isfinite(value) for value in values):
        raise FloatingPointError("Non-finite training loss")
    torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=1.0, error_if_nonfinite=True)
    optimizer.step()
    return values


def file_digest(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def model_digests(directory):
    model_files = sorted(
        path for path in directory.iterdir() if path.is_file()
        and path.suffix in {".json", ".safetensors", ".txt", ".model", ".vocab", ".tiktoken"}
    )
    return {path.name: file_digest(path) for path in model_files}


def run_config(args, device):
    config = {
        "recipe": 1,
        "options": {
            key: getattr(args, key) for key in (
                "model", "batch", "epochs", "lr", "mse_scale", "weight", "temperature",
                "seed", "english_seed", "english_count", "precision",
            )
        },
        "device": str(device),
        "torch_version": str(torch.__version__),
        "numpy_version": np.__version__,
        "data_sha256": {
            key: file_digest(getattr(args, key))
            for key in ("captions", "split", "teacher_vectors", "image_vectors", "holdout")
        },
        "translation_sha256": sorted(file_digest(path) for path in args.translations),
        "base_model_sha256": model_digests(args.base_model),
    }
    if args.repeat_order:
        config["options"]["repeat_order"] = True
    if args.init_checkpoint:
        config["init_checkpoint_sha256"] = file_digest(args.init_checkpoint)
    if args.anchor_objects:
        config["anchor_inputs_sha256"] = {
            "objects": file_digest(args.anchor_objects),
            "glossary": file_digest(args.anchor_glossary or DEFAULT_GLOSSARY),
            "public_queries": file_digest(PUBLIC_QUERIES),
            "challenges": sorted(file_digest(path) for path in args.anchor_challenge),
            "teacher": model_digests(args.anchor_teacher_model),
            "teacher_projection": file_digest(args.anchor_teacher_model / "1_Dense/model.safetensors"),
        }
        if args.anchor_extra:
            config["anchor_inputs_sha256"]["extra"] = sorted(file_digest(path) for path in args.anchor_extra)
    return config


def prepare_anchors(args, corpus, bilingual, english, device):
    pairs = mine_anchors(
        corpus, bilingual, english, args.anchor_objects, args.anchor_glossary or DEFAULT_GLOSSARY,
        [PUBLIC_QUERIES, *args.anchor_challenge], args.anchor_extra,
    )
    if not pairs:
        raise ValueError("No eligible anchor pairs")
    teacher = Teacher(args.anchor_teacher_model, device, args.precision)
    vectors = teacher.encode([en for en, _ in pairs], args.batch)
    if not np.isfinite(vectors).all() or not np.allclose(np.linalg.norm(vectors, axis=1), 1.0, atol=1e-4):
        raise ValueError("Expected finite, normalized teacher anchor targets")
    return pairs, vectors


def checkpoint(path, config, model, optimizer, device, step):
    partial = path.with_suffix(".partial")
    torch.save({
        "config": config,
        "model": model.state_dict(),
        "optimizer": optimizer.state_dict(),
        "step": step,
        "cpu_rng": torch.get_rng_state(),
        "cuda_rng": torch.cuda.get_rng_state(device) if device.type == "cuda" else None,
    }, partial)
    partial.replace(path)


def save_weights(model, path):
    partial = path.with_suffix(path.suffix + ".partial")
    save_file({key: value.detach().cpu().contiguous()
               for key, value in model.state_dict().items()}, partial)
    partial.replace(path)


def train(args):
    device = resolve_device(args.device, args.precision)
    corpus = Corpus.from_args(args)
    images = load_vectors(args.image_vectors, len(corpus.captions))
    targets = load_vectors(args.teacher_vectors, len(corpus.captions))
    holdout = corpus.load_holdout(args.holdout)
    bilingual, english = corpus.training_ids(holdout, args.english_count, args.english_seed)
    per_epoch = math.ceil(len(bilingual) / args.batch) + math.ceil(len(english) / args.batch)
    if not per_epoch:
        raise ValueError("No eligible training examples")

    config = run_config(args, device)
    last = args.output / "checkpoint.pt"
    pair_path = args.output / "anchors.json"
    vector_path = args.output / "anchor-targets.npy"
    anchor_pairs, anchor_targets = (), None
    completed = 0
    if args.resume:
        saved = torch.load(last, map_location="cpu", weights_only=True)
        saved_config = saved["config"].copy()
        # A resume inherits the warm-start provenance from the saved run.
        if "init_checkpoint_sha256" in saved_config:
            config["init_checkpoint_sha256"] = saved_config["init_checkpoint_sha256"]
        anchor_artifacts = saved_config.pop("anchor_artifacts_sha256", None)
        if saved_config != config:
            raise ValueError("The resume inputs, device or recipe differ from the saved run")
        if args.anchor_objects:
            config["anchor_artifacts_sha256"] = {
                path.name: file_digest(path) for path in (pair_path, vector_path)
            }
            if config["anchor_artifacts_sha256"] != anchor_artifacts:
                raise ValueError("Saved anchor pairs or teacher targets have changed")
            anchor_pairs = read_json(pair_path)
            anchor_targets = load_vectors(vector_path, len(anchor_pairs))
        completed = saved["step"]
    elif args.anchor_objects:
        anchor_pairs, anchor_targets = prepare_anchors(args, corpus, bilingual, english, device)

    per_epoch += math.ceil(len(anchor_pairs) / args.batch)
    total = per_epoch * args.epochs
    warmup = max(1, math.ceil(total * 0.1))
    if type(completed) is not int or not 0 <= completed <= total:
        raise ValueError("Invalid resume step in checkpoint")

    torch.manual_seed(args.seed)
    tokenizer = local_tokenizer(args.base_model)
    model = Student(args.model, args.base_model)
    if args.init_checkpoint:
        model.load_state_dict(load_file(args.init_checkpoint), strict=True)
    model.to(device).train()
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, fused=device.type == "cuda")
    if args.resume:
        model.load_state_dict(saved["model"])
        optimizer.load_state_dict(saved["optimizer"])
        torch.set_rng_state(saved["cpu_rng"])
        if saved["cuda_rng"] is not None:
            torch.cuda.set_rng_state(saved["cuda_rng"], device)
        del saved

    print(f"{len(bilingual):,} bilingual, {len(english):,} English-only, "
          f"{len(anchor_pairs):,} anchors, {len(holdout):,} held out")
    start = perf_counter()
    initial_step = completed
    if not args.resume:
        args.output.mkdir(parents=True, exist_ok=False)
        if args.anchor_objects:
            write_json(pair_path, anchor_pairs)
            np.save(vector_path, anchor_targets, allow_pickle=False)
            config["anchor_artifacts_sha256"] = {
                path.name: file_digest(path) for path in (pair_path, vector_path)
            }
        write_json(args.output / "run.json", config)
        checkpoint(last, config, model, optimizer, device, 0)

    for epoch in range(completed // per_epoch, args.epochs):
        batches = schedule(bilingual, english, args.batch, args.seed, epoch, len(anchor_pairs),
                           repeat_order=args.repeat_order)
        start_batch = completed % per_epoch
        for step, (kind, ids) in enumerate(batches[start_batch:], completed + 1):
            factor = min(step / warmup, (total - step + 1) / (total - warmup + 1))
            optimizer.param_groups[0]["lr"] = args.lr * factor
            en, zh, nce = train_batch(
                model, optimizer, tokenizer, corpus, targets, images, ids, kind, args, device,
                anchor_pairs, anchor_targets,
            )
            if step % args.log_every == 0 or step % per_epoch == 0 or step == 1:
                print(
                    f"step={step}/{total} epoch={epoch + 1} stream={kind} "
                    f"mse_en={en:.6g} mse_zh={zh:.6g} nce={nce:.6g} "
                    f"weighted_en={args.mse_scale * en:.6g} weighted_zh={args.mse_scale * zh:.6g} "
                    f"weighted_nce={args.weight * nce:.6g}",
                    flush=True,
                )
            if step % per_epoch == 0:
                model.eval()

                def encode(texts):
                    return encode_student(model, tokenizer, texts, device, args.batch)

                metrics = caption_metrics(encode, corpus, holdout, images)
                if epoch + 1 < args.epochs:
                    save_weights(model, args.output / f"epoch-{epoch + 1:03d}.safetensors")
                write_json(args.output / f"epoch-{epoch + 1:03d}.json", metrics)
                model.train()
            if step % args.checkpoint_every == 0 or step % per_epoch == 0:
                checkpoint(last, config, model, optimizer, device, step)
            completed = step

    save_weights(model, args.output / "student.safetensors")
    print(f"Completed {completed - initial_step:,} updates in {perf_counter() - start:.1f}s", flush=True)


def float_parameter(value, *, allow_zero=False):
    number = float(value)
    if not math.isfinite(number) or number < 0 or (not allow_zero and number == 0):
        raise argparse.ArgumentTypeError("expected a finite nonnegative number" if allow_zero else
                                        "expected a finite positive number")
    return number


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    add_corpus_args(parser)
    parser.add_argument("--holdout", type=Path, required=True)
    parser.add_argument("--image-vectors", type=Path, required=True)
    parser.add_argument("--teacher-vectors", type=Path, required=True)
    parser.add_argument("--model", choices=STUDENTS, required=True)
    parser.add_argument("--base-model", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    start = parser.add_mutually_exclusive_group()
    start.add_argument("--resume", action="store_true", help="continue an existing output directory")
    start.add_argument("--init-checkpoint", type=Path, help="initialize a new run from student.safetensors")
    parser.add_argument("--batch", type=positive_int, default=32)
    parser.add_argument("--epochs", type=positive_int, default=1)
    parser.add_argument("--english-count", type=nonnegative_int, default=200_000)
    parser.add_argument("--english-seed", type=nonnegative_int, default=ENGLISH_SEED)
    parser.add_argument("--seed", type=nonnegative_int, default=HOLDOUT_SEED)
    parser.add_argument("--repeat-order", action="store_true", help="repeat the first epoch's batch order")
    parser.add_argument("--anchor-objects", type=Path, help="enable short anchors with source objects.json")
    parser.add_argument("--anchor-teacher-model", type=Path, help="local TinyCLIP snapshot for anchor targets")
    parser.add_argument("--anchor-glossary", type=Path, help="override the public Chinese subject glossary")
    parser.add_argument("--anchor-challenge", type=Path, action="append", default=[],
                        help="additional public query JSONL to exclude, repeatable")
    parser.add_argument("--anchor-extra", type=Path, action="append", default=[],
                        help="additional training pairs in en/zh JSONL, repeatable")
    parser.add_argument("--lr", type=float_parameter, default=2e-5)
    parser.add_argument("--mse-scale", type=float_parameter, default=1.0)
    parser.add_argument("--lambda", dest="weight", type=lambda x: float_parameter(x, allow_zero=True), default=0.1)
    parser.add_argument("--temperature", type=float_parameter, default=0.05)
    parser.add_argument("--device", default="auto")
    parser.add_argument("--precision", choices=("fp32", "bf16"), default="fp32")
    parser.add_argument("--log-every", type=positive_int, default=25)
    parser.add_argument("--checkpoint-every", type=positive_int, default=500)
    args = parser.parse_args()
    if args.anchor_objects and not args.anchor_teacher_model:
        parser.error("--anchor-objects requires --anchor-teacher-model")
    if not args.anchor_objects and (args.anchor_teacher_model or args.anchor_glossary or args.anchor_challenge or args.anchor_extra):
        parser.error("anchor options require --anchor-objects")
    with sdpa_kernel([SDPBackend.EFFICIENT_ATTENTION, SDPBackend.MATH]):
        train(args)


if __name__ == "__main__":
    main()
