"""ONNX metadata and runtime checks for fixed and symbolic sequence axes."""

from unittest import TestCase
from unittest.mock import Mock

import numpy as np

from infer import OnnxEncoder, accepts_width


class EncoderContractTests(TestCase):
    def test_width_contract(self):
        for width in (64, "sequence", None):
            self.assertTrue(accepts_width(["batch", width], 64))
        for shape in ([], [64], ["batch", 65], [1, 64, 1]):
            self.assertFalse(accepts_width(shape, 64))

    def setUp(self):
        self.encoder = OnnxEncoder.__new__(OnnxEncoder)
        self.encoder.metadata = {"prefix": "", "maxLength": 64}
        self.encoder.tokenizer = Mock(return_value={
            "input_ids": np.zeros((2, 64)), "attention_mask": np.ones((2, 64))
        })
        self.encoder.session = Mock()
        self.texts = ["glowing mushroom", "蓝色史莱姆"]

    def test_invalid_dynamic_input_is_rejected_before_inference(self):
        self.encoder.tokenizer.return_value["attention_mask"] = np.ones((2, 63))
        with self.assertRaisesRegex(ValueError, "64 tokens"):
            self.encoder.encode_batch(self.texts)
        self.encoder.session.run.assert_not_called()

    def test_dynamic_output_is_checked_after_inference(self):
        for width in (128, 256):
            vectors = np.eye(2, width, dtype=np.float32)
            self.encoder.session.run.return_value = [vectors]
            if width == 256:
                np.testing.assert_array_equal(self.encoder.encode_batch(self.texts), vectors)
            else:
                with self.assertRaisesRegex(ValueError, "invalid unit embeddings"):
                    self.encoder.encode_batch(self.texts)
