"""Export an offline-trained student as FP32 and INT8 ONNX bundles."""

import argparse
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import torch

from data import DIMENSIONS, write_json
from infer import ONNX_FILES, OnnxEncoder
from quantize import weight_only
from models import MAX_LENGTH, STUDENTS, load_student, local_tokenizer, tokenize


def export_fp32(model, tokenizer, texts, output):
    tokens = tokenize(tokenizer, texts, model.prefix, MAX_LENGTH, fixed=True)
    with torch.inference_mode():
        expected = model(**tokens).numpy()
        torch.onnx.export(
            model,
            (tokens["input_ids"], tokens["attention_mask"]),
            str(output),
            input_names=["input_ids", "attention_mask"],
            output_names=["embedding"],
            dynamic_axes={name: {0: "batch"} for name in ("input_ids", "attention_mask", "embedding")},
            opset_version=17,
            dynamo=False,
            external_data=False,
        )
    return expected


def export(args):
    import onnx
    from onnxruntime.quantization import QuantType, quantize_dynamic

    if args.output.exists():
        raise FileExistsError(args.output)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    device = torch.device("cpu")
    model = load_student(args.model, args.base_model, args.checkpoint, device, attention="eager")
    tokenizer = local_tokenizer(args.base_model)
    if not tokenizer.is_fast:
        raise ValueError("Export requires a fast tokenizer with tokenizer.json support")

    with TemporaryDirectory(prefix=".onnx-", dir=args.output.parent) as staging:
        bundle = Path(staging) / "bundle"
        bundle.mkdir()
        tokenizer.save_pretrained(bundle, legacy_format=False)
        config = model.encoder.config.to_dict()
        config.pop("_name_or_path", None)
        config.pop("name_or_path", None)
        write_json(bundle / "config.json", config)
        write_json(bundle / "model.json", {
            "prefix": model.prefix, "maxLength": MAX_LENGTH, "dimensions": DIMENSIONS,
        })
        fp32 = bundle / ONNX_FILES["fp32"]
        int8 = bundle / ONNX_FILES["int8"]
        texts = ["glowing mushroom", "蓝色史莱姆"]
        expected = export_fp32(model, tokenizer, texts, fp32)
        onnx.checker.check_model(str(fp32))
        if args.quantization == "weight-only":
            weight_only(fp32, int8)
        else:
            quantize_dynamic(
                str(fp32), str(int8), weight_type=QuantType.QInt8,
                per_channel=True, op_types_to_quantize=["MatMul", "Gather"],
                extra_options={"MatMulConstBOnly": True},
            )
        onnx.checker.check_model(str(int8))
        graph = onnx.load(int8, load_external_data=False)
        if not any(t.data_type == onnx.TensorProto.INT8 for t in graph.graph.initializer):
            raise ValueError("The INT8 graph contains no quantized parameters")
        del graph

        for precision in ONNX_FILES:
            encoder = OnnxEncoder(bundle, precision)
            actual = encoder.encode_batch(texts)
            single = encoder.encode_batch(texts[:1])
            if precision == "fp32":
                np.testing.assert_allclose(actual, expected, atol=1e-4, rtol=1e-4)
                np.testing.assert_allclose(single, actual[:1], atol=1e-4, rtol=1e-4)
            else:
                cosines = (actual * expected).sum(axis=1)
                print("INT8 sample cosine against the trained encoder:", cosines.tolist())
            print(f"{encoder.path.name}: {encoder.path.stat().st_size:,} bytes")
            del encoder
        bundle.rename(args.output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", choices=STUDENTS, required=True)
    parser.add_argument("--base-model", type=Path, required=True)
    parser.add_argument("--checkpoint", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--quantization", choices=("weight-only", "dynamic"), default="weight-only")
    export(parser.parse_args())


if __name__ == "__main__":
    main()
