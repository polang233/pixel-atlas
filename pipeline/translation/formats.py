"""Local input formats and validation for the translation queue."""

import ast
import csv
import json
import re
import struct

HAN = r"\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\U00020000-\U000323af"
QUERY = re.compile(rf"[{HAN}A-Za-z0-9]{{2,6}}")
HAN_CHAR = re.compile(rf"[{HAN}]")
LATIN_TOKEN = re.compile(r"[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)*")
SURROGATE = re.compile(r"[\ud800-\udfff]")
WORD = re.compile(r"\w+")


def unique_keys(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError(f"Duplicate JSON field: {key}")
        obj[key] = value
    return obj


def read_json(path):
    with path.open(encoding="utf-8-sig") as source:
        return json.load(source, object_pairs_hook=unique_keys)


def valid_id(value, size):
    return type(value) is int and 0 <= value < size


def read_ids(path, size):
    ids = read_json(path)
    if (
        not isinstance(ids, list)
        or any(not valid_id(idx, size) for idx in ids)
        or len(set(ids)) != len(ids)
    ):
        raise ValueError(f"{path}: expected a JSON array of unique source IDs")
    return ids


def read_split(path, size):
    """Read the dataset's one-dimensional integer or boolean NPY split."""
    with path.open("rb") as source:
        magic = source.read(8)
        version = magic[6:]
        if magic[:6] != b"\x93NUMPY" or version not in (b"\x01\x00", b"\x02\x00", b"\x03\x00"):
            raise ValueError(f"{path}: unsupported NPY version")
        width = 2 if version[0] == 1 else 4
        header_length = int.from_bytes(source.read(width), "little")
        if not 0 < header_length <= 10000:
            raise ValueError(f"{path}: invalid NPY header length")
        try:
            encoding = "utf-8" if version[0] == 3 else "latin-1"
            header = ast.literal_eval(source.read(header_length).decode(encoding).strip())
        except (SyntaxError, ValueError, RecursionError) as error:
            raise ValueError(f"{path}: invalid NPY header") from error
        dtype = header.get("descr") if isinstance(header, dict) else None
        match = re.fullmatch(r"([<>|=])([iub])([1248])", dtype) if isinstance(dtype, str) else None
        if not match or header.get("shape") != (size,) or type(header.get("fortran_order")) is not bool:
            raise ValueError(f"{path}: expected an integer or boolean NPY vector of length {size}")
        order, kind, width = match.groups()
        width = int(width)
        if width != 1 and (order == "|" or kind == "b"):
            raise ValueError(f"{path}: invalid NPY split dtype")
        data = source.read(size * width + 1)
        if len(data) != size * width:
            raise ValueError(f"{path}: incorrect NPY payload size")
    if width == 1:
        values = data
    else:
        # Negative signed values also decode as out-of-range unsigned values.
        code = {2: "H", 4: "I", 8: "Q"}[width]
        values = bytes(min(number, 2) for (number,) in struct.iter_unpack(order + code, data))
    if any(flag > 1 for flag in set(values)):
        raise ValueError(f"{path}: split values must be 0 or 1")
    return values


def existing_ids(paths, captions):
    """Use the training loader's schema for already accepted translations."""
    records = {}
    for path in paths:
        with path.open(encoding="utf-8-sig") as source:
            for line_number, line in enumerate(source, 1):
                if not line.strip():
                    continue
                try:
                    row = json.loads(line, object_pairs_hook=unique_keys)
                    if not isinstance(row, dict):
                        raise ValueError("expected a translation object")
                    idx, zh, queries = row.get("id"), row.get("zh"), row.get("queries", [])
                    if not valid_id(idx, len(captions)) or row.get("en") != captions[idx]:
                        raise ValueError("source id/en mismatch")
                    if (
                        not isinstance(zh, str) or not zh.strip()
                        or not isinstance(queries, list)
                        or any(not isinstance(query, str) or not query.strip() for query in queries)
                    ):
                        raise ValueError("invalid zh or queries")
                    if records.setdefault(idx, (zh, queries)) != (zh, queries):
                        raise ValueError(f"conflicting translations for ID {idx}")
                except ValueError as error:
                    raise ValueError(f"{path}:{line_number}: {error}") from error
    return set(records)


def read_glossary(path):
    terms = {}
    if path is None:
        return terms
    with path.open(encoding="utf-8-sig", newline="") as source:
        reader = csv.reader(source, delimiter="\t")
        for fields in reader:
            if not fields or not any(field.strip() for field in fields):
                continue
            if not terms and fields in (["en", "zh"], ["en", "zh", "count"]):
                continue
            if len(fields) not in (2, 3):
                raise ValueError(f"{path}:{reader.line_num}: expected en, zh and optional count")
            en, zh = " ".join(fields[0].split()).casefold(), fields[1].strip()
            if not en or not zh or terms.setdefault(en, zh) != zh:
                raise ValueError(f"{path}:{reader.line_num}: empty or conflicting glossary term")
    return terms


def matching_glossary(terms, items):
    text = "\n".join(" ".join(item["en"].split()).casefold() for item in items)
    words = set(WORD.findall(text))
    return {
        en: zh
        for en, zh in terms
        if en in words or (
            not WORD.fullmatch(en) and re.search(rf"(?<!\w){re.escape(en)}(?!\w)", text)
        )
    }


def translation_error(item, en):
    if "en" in item and item["en"] != en:
        return "en must match the source caption exactly"
    zh = item.get("zh")
    if not isinstance(zh, str) or not zh.strip():
        return "zh must be a nonempty string"
    if SURROGATE.search(zh):
        return "zh contains an invalid Unicode character"
    source_tokens = {token.casefold() for token in LATIN_TOKEN.findall(en)}
    for token in LATIN_TOKEN.findall(zh):
        letters = sum(char.isalpha() for char in token)
        if letters > 1 and token.casefold() not in source_tokens and not any(
            char.isdigit() for char in token
        ):
            return f"unexpected English in zh: {token}"
    queries = item.get("queries")
    if (
        not isinstance(queries, list) or len(queries) != 2
        or any(
            not isinstance(query, str) or not QUERY.fullmatch(query) or not HAN_CHAR.search(query)
            for query in queries
        )
    ):
        return "queries must contain two 2–6 character search terms with Han characters"
    if queries[0].casefold() == queries[1].casefold():
        return "queries must be distinct"
    return None
