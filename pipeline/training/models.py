"""Local-only TinyCLIP teacher and multilingual student encoders."""

from contextlib import nullcontext
from pathlib import Path

import numpy as np
import torch
from safetensors.torch import load_file
from torch import nn
from torch.nn import functional as F
from transformers import AutoConfig, AutoModel, AutoTokenizer, CLIPTextConfig, CLIPTextModel

from data import DIMENSIONS

MAX_LENGTH = 64
STUDENTS = {
    "granite": ("cls", ""),
    "e5": ("mean", "query: "),
    "minilm": ("mean", ""),
}


def tokenize(tokenizer, texts, prefix, length, *, fixed=False):
    return tokenizer(
        [prefix + text for text in texts],
        padding="max_length" if fixed else True,
        truncation=True,
        max_length=length,
        return_token_type_ids=False,
        return_tensors="pt",
    )


def resolve_device(name, precision="fp32"):
    if name == "auto":
        name = "cuda" if torch.cuda.is_available() else "cpu"
    device = torch.device(name)
    if device.type == "cuda" and not torch.cuda.is_available():
        raise ValueError("CUDA was requested but is unavailable")
    if precision == "bf16":
        if device.type != "cuda":
            raise ValueError("BF16 mode requires CUDA")
        with torch.cuda.device(device):
            if not torch.cuda.is_bf16_supported(including_emulation=False):
                raise ValueError("BF16 mode requires native support on the selected CUDA device")
    return device


def autocast(device, precision):
    if precision == "bf16":
        return torch.autocast(device.type, dtype=torch.bfloat16, cache_enabled=False)
    return nullcontext()


def unit_vectors(vectors, device):
    tensor = torch.tensor(vectors, dtype=torch.float32, device=device)
    norms = tensor.norm(dim=-1, keepdim=True)
    if not torch.isfinite(norms).all() or (norms <= 0).any():
        raise ValueError("Expected finite, nonzero vectors")
    return tensor / norms


class Student(nn.Module):
    def __init__(self, model_type, path, attention="sdpa"):
        super().__init__()
        if not Path(path).is_dir():
            raise FileNotFoundError(path)
        self.pooling, self.prefix = STUDENTS[model_type]
        config = AutoConfig.from_pretrained(path, local_files_only=True)
        expected_type = "modernbert" if model_type == "granite" else "bert"
        if config.model_type != expected_type:
            raise ValueError(f"{model_type} expects a {expected_type} base encoder")
        if hasattr(config, "reference_compile"):
            config.reference_compile = False
        options = {} if model_type == "granite" else {"add_pooling_layer": False}
        self.encoder = AutoModel.from_pretrained(
            path,
            config=config,
            local_files_only=True,
            use_safetensors=True,
            dtype=torch.float32,
            attn_implementation=attention,
            **options,
        )
        self.dense = nn.Linear(self.encoder.config.hidden_size, DIMENSIONS, bias=False)

    def forward(self, input_ids, attention_mask):
        hidden = self.encoder(input_ids=input_ids, attention_mask=attention_mask).last_hidden_state
        if self.pooling == "cls":
            pooled = hidden[:, 0]
        else:
            mask = attention_mask.unsqueeze(-1).to(hidden.dtype)
            pooled = (hidden * mask).sum(dim=1) / mask.sum(dim=1).clamp_min(1.0)
        return F.normalize(self.dense(pooled).float(), dim=-1)


def local_tokenizer(path):
    if not Path(path).is_dir():
        raise FileNotFoundError(path)
    return AutoTokenizer.from_pretrained(
        path, local_files_only=True, use_fast=True, padding_side="right", truncation_side="right"
    )


def load_student(model_type, path, checkpoint, device, attention="sdpa"):
    student = Student(model_type, path, attention)
    student.load_state_dict(load_file(checkpoint), strict=True)
    return student.to(device).eval()


@torch.inference_mode()
def encode_student(student, tokenizer, texts, device, batch_size):
    chunks = []
    for offset in range(0, len(texts), batch_size):
        tokens = tokenize(tokenizer, texts[offset:offset + batch_size], student.prefix, MAX_LENGTH)
        chunks.append(student(**tokens.to(device)).cpu())
    return torch.cat(chunks).numpy()


class Teacher:
    def __init__(self, path, device, precision="fp32"):
        path = Path(path)
        self.device = device
        self.precision = precision
        self.tokenizer = local_tokenizer(path)
        config = CLIPTextConfig.from_pretrained(path, local_files_only=True)
        self.encoder = CLIPTextModel(config)
        weights = load_file(path / "model.safetensors")
        expected = set(self.encoder.state_dict())
        if expected == {"text_model." + key for key in weights}:
            weights = {"text_model." + key: tensor for key, tensor in weights.items()}
        elif expected == {key.removeprefix("text_model.") for key in weights}:
            weights = {key.removeprefix("text_model."): tensor for key, tensor in weights.items()}
        self.encoder.load_state_dict(weights, strict=True)
        self.encoder.eval().to(device)
        self.dense = load_file(path / "1_Dense/model.safetensors")["linear.weight"].to(device)
        if self.dense.shape != (512, 512) or config.hidden_size != 512:
            raise ValueError("Expected the TinyCLIP text teacher with its 512 × 512 projection")

    @torch.inference_mode()
    def encode_batch(self, texts):
        tokens = tokenize(self.tokenizer, texts, "", 77).to(self.device)
        with autocast(self.device, self.precision):
            projected = F.linear(self.encoder(**tokens).pooler_output, self.dense)
        normalized = F.normalize(projected.float(), dim=-1)
        return F.normalize(normalized[:, :DIMENSIONS], dim=-1).cpu().numpy()

    def encode(self, texts, batch_size):
        return np.concatenate([
            self.encode_batch(texts[offset:offset + batch_size])
            for offset in range(0, len(texts), batch_size)
        ])
