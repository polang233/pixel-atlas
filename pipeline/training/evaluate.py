"""Score teacher, PyTorch student and ONNX bundles on evaluation-only inputs."""

import argparse
from pathlib import Path
from time import perf_counter

import numpy as np

from data import Corpus, add_corpus_args, load_vectors, positive_int, read_jsonl, write_json
from infer import OnnxEncoder
from models import STUDENTS, Teacher, encode_student, load_student, local_tokenizer, resolve_device
from retrieval import caption_metrics, full_index_topk, query_metrics

PUBLIC_QUERIES = Path(__file__).resolve().parent / "eval" / "queries-zh.jsonl"


def load_queries(path):
    queries = list(read_jsonl(path))
    fields = ("id", "zh", "en", "category")
    if not queries or any(
        any(not isinstance(query.get(field), str) or not query[field].strip() for field in fields)
        or query["category"] == "overall"
        for query in queries
    ) or len({query["id"] for query in queries}) != len(queries):
        raise ValueError("Expected unique query IDs and nonempty zh, en and category fields")
    return queries


def measure_latency(encoder, texts, threads):
    for text in texts[:20]:
        encoder.encode_batch([text])
    milliseconds = []
    for text in texts:
        start = perf_counter()
        encoder.encode_batch([text])
        milliseconds.append(1000 * (perf_counter() - start))
    return {
        "median": float(np.median(milliseconds)),
        "p95": float(np.percentile(milliseconds, 95)),
        "count": len(milliseconds),
        "intra_op_threads": threads,
        "includes_tokenization": True,
    }


def evaluate(args):
    corpus = Corpus.from_args(args)
    ids = corpus.load_holdout(args.holdout, translated_count=args.translated_count)
    if args.independent_of:
        dev_ids = corpus.load_holdout(args.independent_of)
        if not np.all(corpus.split[ids] == 1) or np.isin(ids, dev_ids).any():
            raise ValueError("Independent caption IDs must belong to official validation outside the dev holdout")
    images = load_vectors(args.image_vectors, len(corpus.captions))
    queries = load_queries(args.queries)
    if len(images) < 20:
        raise ValueError("Short-query evaluation requires at least 20 image candidates")
    device = resolve_device(args.device, args.teacher_precision)
    teacher = Teacher(args.teacher_model, device, args.teacher_precision)

    def encode_teacher(texts):
        return teacher.encode(texts, args.batch)

    reference = encode_teacher([query["en"] for query in queries])
    en_rows, en_scores = full_index_topk(reference, images, 20, args.index_chunk)
    zh_texts = [query["zh"] for query in queries]
    results = {}
    for backend in args.backend:
        encoder = None
        if backend == "teacher":
            encode = encode_teacher
        elif backend == "torch":
            student = load_student(args.model, args.base_model, args.checkpoint, device)
            tokenizer = local_tokenizer(args.base_model)

            def encode(texts):
                return encode_student(student, tokenizer, texts, device, args.batch)
        else:
            encoder = OnnxEncoder(args.bundle, backend, args.threads)

            def encode(texts):
                return encoder.encode(texts, args.onnx_batch)

        captions = caption_metrics(encode, corpus, ids, images)
        zh_rows, _ = full_index_topk(encode(zh_texts), images, 20, args.index_chunk)
        summary, details = query_metrics(queries, images, reference, en_rows, en_scores, zh_rows)
        result = {"captions": captions, "short_queries": summary}
        if args.per_query:
            result["queries"] = details
        if encoder is not None:
            result["onnx_bytes"] = encoder.path.stat().st_size
            result["single_query_cpu_ms"] = measure_latency(encoder, zh_texts, args.threads)
        results[backend] = result

    report = {
        "caption_candidates": len(ids),
        "caption_queries": {"en": len(ids), "zh": sum(idx in corpus.translations for idx in ids)},
        "independent_caption_split": args.independent_of is not None,
        "query_candidates": len(images),
        "query_top_k": 20,
        "teacher_precision": args.teacher_precision,
        "results": results,
    }
    if {"fp32", "int8"} <= results.keys():
        fp32, int8 = results["fp32"], results["int8"]
        report["int8_minus_fp32"] = {
            "captions": {
                language: {metric: score - fp32["captions"][language][metric] for metric, score in scores.items()}
                for language, scores in int8["captions"].items()
            },
            "short_queries": {
                category: {
                    metric: (
                        scores[metric] - fp32["short_queries"][category][metric]
                        if scores[metric] is not None and fp32["short_queries"][category][metric] is not None
                        else None
                    )
                    for metric in ("overlap_at_20", "relevance_ratio")
                }
                for category, scores in int8["short_queries"].items()
            },
        }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    write_json(args.output, report, exclusive=True)
    print(f"Saved evaluation for {', '.join(results)} to {args.output}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    add_corpus_args(parser)
    parser.add_argument("--backend", nargs="+", choices=("teacher", "torch", "fp32", "int8"), required=True)
    parser.add_argument("--holdout", type=Path, required=True)
    parser.add_argument("--independent-of", type=Path, help="Assert this evaluation holdout is disjoint from this dev manifest")
    parser.add_argument("--translated-count", type=positive_int, help="Expected Chinese queries in an independent pool")
    parser.add_argument("--image-vectors", type=Path, required=True)
    parser.add_argument("--teacher-model", type=Path, required=True)
    parser.add_argument("--queries", type=Path, default=PUBLIC_QUERIES)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--model", choices=STUDENTS)
    parser.add_argument("--base-model", type=Path)
    parser.add_argument("--checkpoint", type=Path)
    parser.add_argument("--bundle", type=Path)
    parser.add_argument("--device", default="auto")
    parser.add_argument("--teacher-precision", choices=("fp32", "bf16"), default="fp32")
    parser.add_argument("--threads", type=positive_int, default=4)
    parser.add_argument("--batch", type=positive_int, default=64)
    parser.add_argument("--onnx-batch", type=positive_int, default=1)
    parser.add_argument("--index-chunk", type=positive_int, default=32768)
    parser.add_argument("--per-query", action="store_true")
    args = parser.parse_args()
    if args.translated_count and not args.independent_of:
        parser.error("--translated-count requires --independent-of")
    if len(args.backend) != len(set(args.backend)):
        parser.error("each backend may be selected only once")
    if "torch" in args.backend and not all((args.model, args.base_model, args.checkpoint)):
        parser.error("the torch backend requires --model, --base-model and --checkpoint")
    if {"fp32", "int8"}.intersection(args.backend) and args.bundle is None:
        parser.error("ONNX backends require --bundle")
    if args.output.exists():
        parser.error(f"output already exists: {args.output}")
    evaluate(args)


if __name__ == "__main__":
    main()
