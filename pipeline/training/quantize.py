"""INT8 storage with per-token embedding scales and floating-point activations."""

import numpy as np


def weight_only(source, destination):
    import onnx
    from onnx import TensorProto, helper, numpy_helper

    model = onnx.load(source)
    graph = model.graph
    constants = {tensor.name: tensor for tensor in graph.initializer}
    converted = set()
    replacements = []
    nodes = []
    embeddings = 0
    for node in graph.node:
        if node.op_type not in {"Gather", "MatMul"}:
            nodes.append(node)
            continue
        gather = node.op_type == "Gather"
        name = node.input[0 if gather else 1]
        weight = constants.get(name)
        if (weight is None or len(weight.dims) != 2 or weight.data_type != TensorProto.FLOAT
                or (gather and node.input[1] != "input_ids")):
            nodes.append(node)
            continue

        # A shared matrix needs only one reconstructed value. Gather nodes, by
        # contrast, decode only the rows actually requested by this input.
        quantized, scales = name + ".i8", name + ".scales"
        if name not in converted:
            values = numpy_helper.to_array(weight)
            scale = np.maximum(np.max(np.abs(values), axis=1 if gather else 0) / 127, 1e-12).astype(np.float32)
            if gather:
                scale = scale[:, None]
            packed = np.rint(values / scale).clip(-127, 127).astype(np.int8)
            replacements.extend([numpy_helper.from_array(packed, quantized), numpy_helper.from_array(scale, scales)])
            converted.add(name)
            if not gather:
                # Explicit expansion prevents a CPU-only MatMul rewrite that
                # changes activations relative to the browser's WASM backend.
                nodes.append(helper.make_node("Cast", [quantized], [name + ".float"], to=TensorProto.FLOAT))
                nodes.append(helper.make_node("Mul", [name + ".float", scales], [name]))
        if not gather:
            nodes.append(node)
            continue
        embeddings += 1
        output = node.output[0]
        rows, gains, floats = output + ".rows", output + ".gains", output + ".float"
        nodes.extend([
            helper.make_node("Gather", [quantized, node.input[1]], [rows], axis=0),
            helper.make_node("Gather", [scales, node.input[1]], [gains], axis=0),
            helper.make_node("Cast", [rows], [floats], to=TensorProto.FLOAT),
            helper.make_node("Mul", [floats, gains], [output]),
        ])
    if not embeddings or len(converted) < 2:
        raise ValueError("Expected token embeddings and linear layers in the exported encoder")
    kept = [tensor for name, tensor in constants.items() if name not in converted]
    del graph.initializer[:]
    graph.initializer.extend(kept + replacements)
    del graph.node[:]
    graph.node.extend(nodes)
    onnx.checker.check_model(model)
    onnx.save(model, destination)
