"""Mine short bilingual search anchors from translated training captions."""

import re
import unicodedata
from collections import defaultdict
from pathlib import Path

from data import read_captions, read_json, read_jsonl

DEFAULT_GLOSSARY = Path(__file__).resolve().parents[2] / "src/i18n/messages/subjects.zh-CN.json"
PUBLIC_QUERIES = Path(__file__).resolve().parent / "eval/queries-zh.jsonl"
MIN_SUBJECTS = 8
WORD = r"[a-z]+(?:[-'][a-z]+)*"
HAN_PREFIX = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\U00020000-\U000323af]{1,6}")
ARTICLE = re.compile(r"^(?:a|an|the) ")


def en_key(text):
    return " ".join(unicodedata.normalize("NFKC", text).casefold().split())


def zh_key(text):
    return "".join(en_key(text).split())


def phrase_pairs(paths):
    for path in paths:
        for row in read_jsonl(path):
            en, zh = row.get("en"), row.get("zh")
            if any(not isinstance(term, str) or not term.strip() for term in (en, zh)):
                raise ValueError(f"{path}: expected nonempty en and zh query terms")
            yield en.strip(), zh.strip()


def blocked_terms(paths):
    english, chinese = set(), set()
    for en, zh in phrase_pairs(paths):
        english.add(en_key(en))
        chinese.add(zh_key(zh))
    return english, chinese


def mine_anchors(corpus, bilingual, english, objects_path, glossary_path, query_paths, extra_paths=()):
    objects = read_captions(objects_path)
    if len(objects) != len(corpus.captions) or any(not name.strip() for name in objects):
        raise ValueError("Objects must contain one nonempty subject per caption in source ID order")
    glossary = read_json(glossary_path)
    if not isinstance(glossary, dict) or not all(
        en.strip() and isinstance(zh, str) and zh.strip() for en, zh in glossary.items()
    ):
        raise ValueError("Expected a glossary mapping English subject names to Chinese strings")

    blocked_en, blocked_zh = blocked_terms(query_paths)
    # A subject shared with the holdout can also be an entire caption there.
    # Do not reintroduce such short descriptions through the glossary.
    train_ids = set(bilingual)
    for i, split in enumerate(corpus.split):
        if split == 1 or (i in corpus.translations and i not in train_ids):
            blocked_en.add(en_key(corpus.captions[i]))
            if i in corpus.translations:
                blocked_zh.add(zh_key(corpus.translations[i]["zh"]))

    def allowed(en, zh):
        return en_key(en) not in blocked_en and zh_key(zh) not in blocked_zh

    subjects = {objects[idx] for partition in (bilingual, english) for idx in partition}
    labels = {en: glossary[en].strip() for en in subjects if en in glossary}
    patterns = {
        en: re.compile(rf"^({WORD}(?: {WORD})?) {re.escape(en_key(en))}(?![\w'-])")
        for en in labels
    }
    zh_labels = {en: zh_key(zh) for en, zh in labels.items()}
    evidence = defaultdict(set)
    for idx in bilingual:
        subject = objects[idx]
        if subject not in labels:
            continue
        text = ARTICLE.sub("", en_key(corpus.captions[idx]))
        match = patterns[subject].match(text)
        if not match:
            continue
        en = match[1]
        record = corpus.translations[idx]
        for text in (record["zh"], *record["queries"]):
            # Accept a short prefix immediately before the canonical Chinese subject.
            text = zh_key(text)
            end = text.find(zh_labels[subject])
            if 1 <= end <= 6:
                zh = text[:end].removesuffix("的")
                if HAN_PREFIX.fullmatch(zh) and allowed(en, zh):
                    evidence[en, zh].add(subject)

    pairs = {(en, zh) for en, zh in labels.items() if allowed(en, zh)}
    for (en, zh), supported in evidence.items():
        if len({en_key(subject) for subject in supported}) >= MIN_SUBJECTS:
            for subject in supported:
                pair = (f"{en} {subject}", zh + labels[subject])
                if allowed(*pair):
                    pairs.add(pair)
    for en, zh in phrase_pairs(extra_paths):
        if not allowed(en, zh):
            raise ValueError("Additional training phrase overlaps a held-out caption or query")
        pairs.add((en, zh))
    return sorted(pairs)
