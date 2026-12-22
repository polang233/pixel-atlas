"""Run a local ONNX bundle on actual text and print its embeddings as JSON."""

import argparse
import json
from pathlib import Path

import numpy as np

from data import DIMENSIONS, positive_int, read_json

ONNX_FILES = {"fp32": "model.fp32.onnx", "int8": "model.int8.onnx"}


def accepts_width(shape, width):
    # V3 declares a symbolic sequence axis. Check concrete widths here and
    # enforce the actual tensor shapes on both sides of every inference.
    return len(shape) == 2 and (
        shape[1] == width or shape[1] is None or isinstance(shape[1], str)
    )


class OnnxEncoder:
    def __init__(self, bundle, precision="int8", threads=4):
        import onnxruntime as ort
        from transformers import AutoTokenizer

        self.bundle = Path(bundle)
        self.path = self.bundle / ONNX_FILES[precision]
        self.metadata = read_json(self.bundle / "model.json")
        if (
            self.metadata.get("dimensions") != DIMENSIONS
            or self.metadata.get("maxLength") != 64
            or self.metadata.get("prefix") not in ("", "query: ")
        ):
            raise ValueError("Expected a Pixel Atlas model.json with 256 dimensions and 64 tokens")
        for name in ("config.json", "tokenizer.json", "tokenizer_config.json"):
            if not (self.bundle / name).is_file():
                raise FileNotFoundError(self.bundle / name)
        self.tokenizer = AutoTokenizer.from_pretrained(self.bundle, local_files_only=True, use_fast=True)
        options = ort.SessionOptions()
        options.intra_op_num_threads = threads
        options.inter_op_num_threads = 1
        self.session = ort.InferenceSession(
            str(self.path), sess_options=options, providers=["CPUExecutionProvider"]
        )
        inputs = {item.name: item for item in self.session.get_inputs()}
        if set(inputs) != {"input_ids", "attention_mask"} or any(
            item.type != "tensor(int64)" or not accepts_width(item.shape, 64)
            for item in inputs.values()
        ):
            raise ValueError("Expected two [batch, 64] INT64 model inputs")
        outputs = self.session.get_outputs()
        if (
            len(outputs) != 1 or outputs[0].name != "embedding" or outputs[0].type != "tensor(float)"
            or not accepts_width(outputs[0].shape, DIMENSIONS)
        ):
            raise ValueError("Expected a single [batch, 256] float32 embedding output")

    def encode_batch(self, texts):
        tokens = self.tokenizer(
            [self.metadata["prefix"] + text for text in texts],
            padding="max_length",
            truncation=True,
            max_length=self.metadata["maxLength"],
            return_token_type_ids=False,
            return_tensors="np",
        )
        inputs = {name: np.asarray(tokens[name], dtype=np.int64) for name in ("input_ids", "attention_mask")}
        if any(array.shape != (len(texts), 64) for array in inputs.values()):
            raise ValueError("Expected the tokenizer to return 64 tokens per input")
        embeddings = self.session.run(["embedding"], inputs)[0]
        if (
            embeddings.shape != (len(texts), DIMENSIONS)
            or not np.isfinite(embeddings).all()
            or not np.allclose(np.linalg.norm(embeddings, axis=1), 1, atol=1e-4)
        ):
            raise ValueError("The ONNX model returned invalid unit embeddings")
        return embeddings

    def encode(self, texts, batch_size=32):
        return np.concatenate([
            self.encode_batch(texts[i:i + batch_size]) for i in range(0, len(texts), batch_size)
        ])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", type=Path, required=True)
    parser.add_argument("--precision", choices=ONNX_FILES, default="int8")
    parser.add_argument("--threads", type=positive_int, default=4)
    parser.add_argument("queries", nargs="+")
    args = parser.parse_args()
    encoder = OnnxEncoder(args.bundle, args.precision, args.threads)
    print(json.dumps({"embeddings": encoder.encode(args.queries).tolist()}, allow_nan=False))


if __name__ == "__main__":
    main()
