"""Stage the measured web export and its card locally. Never copy experiment folders."""

import argparse
import hashlib
import json
import shutil
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
INT8 = "model.int8.onnx"
FP32 = "model.fp32.onnx"
WEB = (INT8, "config.json", "model.json", "tokenizer.json", "tokenizer_config.json")
# Each measured graph pair has its own model card.
EXPECTED = {
    INT8: "b8831ff8065b59684ada20290f62f5161e9ceeb12b8e180a4795bee4b05b39a7",
    FP32: "047d69d7073edf7ea34e2472d54537c3fb284d93d10288027b5b866c0252e637",
}
ROUND2 = {
    INT8: "38d3551a179a225eaff54b370ac1a8360e7c61910f35c91331a25a8f7c357d3f",
    FP32: "674982d077b28a2ed1ed9cb07a5967ae3115a6c14d15c63923e469c1c2aa78c0",
}
ROUND3 = {
    INT8: "66db7036dd7917a6fc9bcb5b4401fa068f0846ca1f98946325d461d3aa118229",
    FP32: "d4aacb5b8e93a95e8da9520507535a4faecb817acbf3371d4c2325defee5d600",
    "config.json": "cbafb0b318a789a22e8f4e12567d1330a65e4551cfd4f9b436ce315e151e9a93",
    "model.json": "5c50ac6c93341c273bdb47e5c0c196e94e26e9ab3b0661110068bb13849a2e75",
    "tokenizer.json": "51947676cae1f991fa51c6b9a24e14ee5460e5f0b9f692f13bb3159829d1592a",
    "tokenizer_config.json": "502d7ee2ccbbbce5c96407480b120ef21cba1e5e1e7d36e4b56cdceb4c142772",
}
ROUND4 = {
    "config.json": "b5a05b490d527101d2a86ff1abd85282b508a96070995d9176ef8ddda5d244dd",
    "model.int8.onnx": "f67570185d41c4d3abcd92f1116d241249647db4ac7eedcb13117e99f4277a3f",
    "model.json": "bd5eb63eb68f58189c88d838b83a8bfcff781f2c40bbfe4181fbff51c3904f83",
    "tokenizer.json": "cad551d5600a84242d0973327029452a1e3672ba6313c2a3c3d69c4310e12719",
    "tokenizer_config.json": "0b3efc37f26e3a774e532fea3a91a4dd45264f7a2b3016f05ab5a4291f9e82bf",
    "model.fp32.onnx": "1ca0ee277556b95b8d78bd54407694f8c80805c0362b7a85aa99bb4878dad41a",
}
ROUND5 = {
    INT8: "1637c74bb418b66b75f281eab8958c96591820a3d265339032959f3d8252547f",
    FP32: "255c60a5b79aad57000f19bbf6d9ce3ef05c6e4f28a2829c2602253fb7805bed",
    "config.json": "6d2809e7ee18293e1befd72a830ff56d91c153c5b142b26ab98c18fdbda64cec",
    "model.json": "bd5eb63eb68f58189c88d838b83a8bfcff781f2c40bbfe4181fbff51c3904f83",
    "tokenizer.json": "51947676cae1f991fa51c6b9a24e14ee5460e5f0b9f692f13bb3159829d1592a",
    "tokenizer_config.json": "129f2f7959142e255e5b2994d73633fb9f9c58881eb4148b9c68bb1b6a5fe7e2",
}
RELEASES = (
    (EXPECTED, "README.md", "NOTICE.txt"),
    (ROUND2, "ROUND2.md", "NOTICE.txt"),
    (ROUND3, "ROUND3.md", "NOTICE.txt"),
    (ROUND4, "ROUND4.md", "NOTICE-ROUND4.txt"),
    (ROUND5, "ROUND5.md", "NOTICE.txt"),
)


def digest(path):
    with path.open("rb") as f:
        sha = hashlib.sha256()
        for block in iter(lambda: f.read(1024 * 1024), b""):
            sha.update(block)
        return sha.hexdigest()


def package(web, output, fp32=None):
    if output.exists():
        raise FileExistsError(output)
    files = {name: web / name for name in WEB}
    if fp32:
        files[FP32] = fp32
    for name, path in files.items():
        if path.is_symlink() or not path.is_file():
            raise ValueError(f"Expected a regular file for {name}")
    files.update({
        "Apache-2.0.txt": ROOT / "public/licenses/Apache-2.0.txt",
    })
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent) as temp:
        stage = Path(temp) / "model"
        stage.mkdir()
        sums = {}
        for name, path in files.items():
            shutil.copyfile(path, stage / name)
            sums[name] = digest(stage / name)
        for expected, card, notice in RELEASES:
            if sums[INT8] == expected[INT8]:
                break
        else:
            raise ValueError(f"{INT8} differs from the measured release. Recheck the weights and model card.")
        for name in expected.keys() & sums.keys():
            if sums[name] != expected[name]:
                raise ValueError(f"{name} differs from the measured release. Recheck the weights and model card.")
        body = (ROOT / "hf/model" / card).read_bytes()
        if expected is ROUND3:
            examples = ROOT / "docs/figures/search-examples.png"
            if examples.is_file():
                shutil.copyfile(examples, stage / examples.name)
                sums[examples.name] = digest(stage / examples.name)
            else:
                body = b"".join(line for line in body.splitlines(keepends=True)
                                if b"](../../docs/figures/search-examples.png)" not in line)
        (stage / "README.md").write_bytes(body.replace(b"../../docs/figures/", b""))
        sums["README.md"] = digest(stage / "README.md")
        shutil.copyfile(ROOT / "hf/model" / notice, stage / "NOTICE.txt")
        sums["NOTICE.txt"] = digest(stage / "NOTICE.txt")
        if expected is ROUND3:
            figure = ROOT / "docs/figures/search-results-en.svg"
            shutil.copyfile(figure, stage / figure.name)
            sums[figure.name] = digest(stage / figure.name)
        configs = {}
        for name in WEB:
            if name.endswith(".json"):
                config = json.loads((stage / name).read_text(encoding="utf-8-sig"))
                if not isinstance(config, dict) or not config:
                    raise ValueError(f"Expected a configuration object in {name}")
                configs[name] = config
        spec = configs["model.json"]
        if (spec.get("dimensions"), spec.get("maxLength"), spec.get("prefix")) != (256, 64, ""):
            raise ValueError("Unexpected model export dimensions, length or prefix")
        (stage / "SHA256SUMS").write_text(
            "".join(f"{sums[name]}  {name}\n" for name in sorted(sums)), encoding="utf-8"
        )
        stage.rename(output)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--web", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--fp32", type=Path)
    args = parser.parse_args()
    package(args.web, args.out, args.fp32)
