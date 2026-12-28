import argparse
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import quote

CLI = Path(__file__).resolve().parents[1] / "cli" / "pixel-atlas.mjs"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("query", type=str.strip)
    parser.add_argument("--base")
    parser.add_argument("--limit", default="5")
    parser.add_argument("--out")
    args = parser.parse_args()
    if not args.query:
        parser.error("Provide a search query")
    if args.out is not None and not args.out.lower().endswith(".png"):
        parser.error("--out must end in .png")

    def run(command, *params):
        options = [] if args.base is None else ["--base=" + args.base]
        return json.loads(subprocess.check_output(["node", str(CLI), command, *options, *params]))

    hits = run("search", "--limit=" + args.limit, "--", args.query)
    url = "https://pixelatlas.org/explore/?q=" + quote(args.query, safe="")
    first = None
    if hits:
        cell = str(hits[0]["cell"])
        if args.out:
            with TemporaryDirectory(prefix="pixel-atlas-") as folder:
                png = Path(folder) / "first.png"
                first = run("get", cell, "--out", str(png))
                data = png.read_bytes()
                Path(args.out).parent.mkdir(parents=True, exist_ok=True)
                with open(args.out, "xb") as target:
                    target.write(data)
                first["output"] = args.out
        else:
            first = run("get", cell)
    print(json.dumps(dict(url=url, hits=hits, first=first), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
    except OSError as error:
        sys.exit(str(error))
