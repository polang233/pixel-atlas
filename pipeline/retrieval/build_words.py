"""Encode the offline bilingual vocabulary with the locally available teacher."""
import argparse
import csv
import os
import re
import time
import unicodedata
from pathlib import Path
from uuid import uuid4

HAN = re.compile(r"[\u3400-\u9fff]")

os.environ["HF_HUB_OFFLINE"] = "1"
os.environ["TRANSFORMERS_OFFLINE"] = "1"
os.environ["TOKENIZERS_PARALLELISM"] = "false"

import numpy as np

from build_images import read_json, write_json


def key(text):
    text = unicodedata.normalize("NFKC", text).lower()
    return " ".join(re.sub(r"[^\w\u3400-\u9fff]+|_", " ", text).split())


def legacy_aliases(path):
    source = path.read_text(encoding="utf-8")
    dictionary = source.split("const DICT:", 1)[1].split("\n}", 1)[0]
    colors = source.split("const COLORS:", 1)[1].split("\n}", 1)[0]
    aliases = dict(re.findall(r"^\s*([\u3400-\u9fff]+): '([^']+)',", dictionary, re.M))
    for short, long, english in re.findall(r"^\s*(\w+): C\('([^']+)', '([^']+)'", colors, re.M):
        aliases.update({short: english, long: english})
    if len(aliases) < 100:
        raise ValueError("Could not extract the legacy search dictionary")
    return aliases


def tsv_aliases(paths):
    aliases = {}
    for path in paths:
        with path.open(encoding="utf-8-sig", newline="") as source:
            for line, fields in enumerate(csv.reader(source, delimiter="\t"), 1):
                if not fields or not any(field.strip() for field in fields) or fields[0].lstrip().startswith("#"):
                    continue
                english = key(fields[0])
                if english in {"en", "english", "subject", "term", "subject en"}:
                    if line == 1 or fields[1:2] in (["zh"], ["chinese"]):
                        continue
                if not english or HAN.search(english) or len(fields) < 2:
                    raise ValueError(f"{path}:{line}: expected English term followed by Chinese aliases")
                for field in fields[1:]:
                    for alias in re.split(r"[|;；、]", field):
                        alias = key(alias)
                        if HAN.search(alias):
                            aliases.setdefault(alias, english)
    return aliases


def vocabulary(subjects, config, extra, legacy):
    aliases = {key(a): key(b) for a, b in legacy.items()}
    aliases.update(extra)
    aliases.update({key(a): key(b) for a, b in config["aliases"].items()})
    words = set(map(key, subjects)) | set(config["styles"]) | set(map(key, config["phrases"]))
    words.update(aliases.values())
    # Encode frequent English modifiers and heads even when they appear only in compound labels.
    from collections import Counter
    tokens = Counter(token for term in words for token in term.split())
    words.update(token for token, count in tokens.items() if count >= 2)
    return sorted(words - {""}), aliases


def encode(texts, path, batch_size, device):
    import torch
    from safetensors.torch import load_file
    from transformers import AutoTokenizer, CLIPTextConfig, CLIPTextModel

    torch.set_num_threads(2)
    device = torch.device(device if device != "auto" else "mps" if torch.backends.mps.is_available() else "cpu")
    tokenizer = AutoTokenizer.from_pretrained(path, local_files_only=True)
    model = CLIPTextModel(CLIPTextConfig.from_pretrained(path, local_files_only=True))
    state = load_file(path / "model.safetensors")
    expected = set(model.state_dict())
    weights = {}
    for name, tensor in state.items():
        prefixed = "text_model." + name
        bare = name.removeprefix("text_model.")
        target = next((k for k in (name, prefixed, bare) if k in expected), name)
        weights[target] = tensor
    model.load_state_dict(weights)
    del state, weights
    model.eval().to(device)
    dense, = load_file(path / "1_Dense" / "model.safetensors").values()
    dense = dense[:256].float().to(device)
    with torch.inference_mode():
        for start in range(0, len(texts), batch_size):
            batch = texts[start:start + batch_size]
            tokens = tokenizer(batch, padding="max_length", truncation=True, max_length=24,
                               return_tensors="pt").to(device)
            projected = model(**tokens).pooler_output @ dense.T
            vectors = torch.nn.functional.normalize(projected, dim=-1).cpu().numpy()
            yield vectors
            if start == 0 or (start // batch_size + 1) % 20 == 0:
                print(f"Encoded {start + len(batch):,}/{len(texts):,} terms", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", required=True, type=Path)
    parser.add_argument("--stage", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--tsv", type=Path, action="append", default=[])
    parser.add_argument("--batch-size", type=int, default=96)
    parser.add_argument("--device", default="auto", choices=["auto", "cpu", "mps"])
    args = parser.parse_args()
    start = time.monotonic()
    here = Path(__file__).resolve().parent
    config = read_json(here / "terms.json")
    images = read_json(args.stage / "images.json")
    src = here.parent.parent / "src"
    labels = read_json(src / "i18n/messages/subjects.zh-CN.json")
    if set(labels) != set(images["subjects"]):
        raise ValueError("The Chinese subject catalog and image labels must cover the same subjects")
    extra = {key(zh): key(en) for en, zh in labels.items()}
    if len(extra) != len(labels):
        raise ValueError("Duplicate Chinese subject names after normalization")
    for zh, en in tsv_aliases(args.tsv).items():
        extra.setdefault(zh, en)
    words, aliases = vocabulary(images["subjects"], config, extra, legacy_aliases(src / "search-zh.ts"))
    # Every canonical name must retrieve the same vector as its English original.
    aliases.update({key(zh): key(en) for en, zh in labels.items()})
    styles = config["styles"]
    # Keep plain subject embeddings separate when a style key is also a subject label.
    query_prompts = config["queryPrompts"]
    prompts = [query_prompts.get(word, word) for word in words] + list(styles.values())
    with (args.stage / "words.bin").open("wb") as out:
        for batch in encode(prompts, args.model, args.batch_size, args.device):
            if not np.all(np.isfinite(batch)):
                raise ValueError("Teacher returned a non-finite vector")
            np.rint(batch / np.abs(batch).max(axis=1, keepdims=True) * 127).astype(np.int8).tofile(out)
    write_json(args.stage / "words.json", {"words": words, "aliases": aliases,
                                         "styles": {s: len(words) + i for i, s in enumerate(styles)}})
    generation = "v1-" + uuid4().hex[:12]
    args.output.mkdir(parents=True, exist_ok=True)
    temporary_manifest = args.stage.parent / (generation + ".json")
    write_json(temporary_manifest, {"version": 1, "generation": generation, **images})
    args.stage.rename(args.output / generation)
    temporary_manifest.replace(args.output / "manifest.json")
    print(f"Installed local index {generation} with {len(words):,} terms and {len(aliases):,} aliases"
          f" in {time.monotonic() - start:.1f}s", flush=True)


if __name__ == "__main__":
    main()
