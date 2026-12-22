"""Encode English captions to FP16 TinyCLIP targets in original source ID order."""

import argparse
from pathlib import Path

import numpy as np

from data import DIMENSIONS, positive_int, read_captions
from models import Teacher, resolve_device


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--captions", type=Path, required=True)
    parser.add_argument("--teacher-model", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--batch", type=positive_int, default=128)
    parser.add_argument("--device", default="auto")
    parser.add_argument("--precision", choices=("fp32", "bf16"), default="fp32")
    args = parser.parse_args()
    if args.output.exists():
        parser.error(f"output already exists: {args.output}")
    captions = read_captions(args.captions)
    teacher = Teacher(args.teacher_model, resolve_device(args.device, args.precision), args.precision)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    partial = args.output.with_suffix(args.output.suffix + ".partial")
    with partial.open("xb"):
        pass
    try:
        vectors = np.lib.format.open_memmap(
            partial, mode="w+", dtype=np.float16, shape=(len(captions), DIMENSIONS)
        )
        try:
            for offset in range(0, len(captions), args.batch):
                end = min(offset + args.batch, len(captions))
                features = teacher.encode_batch(captions[offset:end])
                if not np.isfinite(features).all() or not np.allclose(
                    np.linalg.norm(features, axis=1), 1.0, atol=1e-4
                ):
                    raise ValueError(f"Invalid teacher vectors at source IDs {offset}–{end - 1}")
                vectors[offset:end] = features
                if offset // args.batch % 100 == 0 or end == len(captions):
                    print(f"{end:,}/{len(captions):,}", flush=True)
            vectors.flush()
        finally:
            del vectors
        partial.replace(args.output)
    finally:
        partial.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
