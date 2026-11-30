"""Build independent development and benchmark sets for the second model."""

import argparse
import csv
import hashlib
import json
import re
import shutil
from collections import Counter, defaultdict
from pathlib import Path
from urllib.request import urlopen

from openpyxl import load_workbook

from preprocessing import preprocess_text
from training.prepare_dataset import CONTACT, digest, near_duplicate, normalize_key, script_bridge, write_csv
from training.train_model import DATA_DIR as HISTORICAL, ROOT


V2 = ROOT / "data" / "v2"
SPLITS = ("train", "val", "test")
COLUMNS = ("text", "clean_text", "label", "language", "source", "origin", "kind", "group")
SOURCES = {
    "toxifrench_official_test.csv": (
        "https://huggingface.co/datasets/AxelDlv00/ToxiFrench/resolve/2bdafb2/data/test_dataset.csv",
        "sha256", "3b0e0397239d5dcb78e534008eec317125fb3daea7c0e83a4f01e957225737b1",
    ),
    "MagHate-200K.xlsx": (
        "https://zenodo.org/records/20597387/files/MagHate-200K.xlsx?download=1",
        "md5", "81e1182b2ebb48ffa38fa1538a2f6326",
    ),
    "TUNIZI_V1.txt": (
        "https://raw.githubusercontent.com/iCompass-ai/TUNIZI/main/TUNIZI_V1.txt",
        "sha256", "0b835b2af24580e2513e03e6e472ef6eb8b9ee0f5688105ed2f2595eb8575763",
    ),
}
ARABIC_LETTERS = re.compile(r"[\u0621-\u064a]")
LATIN_LETTERS = re.compile(r"[a-z]", re.I)
ARABIZI_DIGITS = re.compile(r"(?<=[a-z])[235789]|[235789](?=[a-z])", re.I)


def verify_sources(fetch: bool) -> dict[str, str]:
    hashes = {}
    V2.mkdir(parents=True, exist_ok=True)
    for filename, (url, algorithm, expected) in SOURCES.items():
        path = V2 / filename
        if not path.is_file() and fetch:
            partial = path.with_suffix(".download")
            with urlopen(url, timeout=60) as response, partial.open("wb") as output:
                shutil.copyfileobj(response, output)
            partial.replace(path)
        if not path.is_file():
            raise ValueError(f"Source manquante · {filename}. Relancer avec --fetch-public.")
        with path.open("rb") as stream:
            if hashlib.file_digest(stream, algorithm).hexdigest() != expected:
                raise ValueError(f"Empreinte inattendue · {filename}")
        with path.open("rb") as stream:
            hashes[filename] = hashlib.file_digest(stream, "sha256").hexdigest()
    return hashes


def features(text: str, language: str) -> dict:
    key = normalize_key(text)
    return {"key": key, "bridge": script_bridge(key) if language.startswith("aeb-") else "", "language": language}


class DuplicateGuard:
    """Keep exact/near duplicates out, including recognized transliteration variants."""

    def __init__(self):
        self.keys = set()
        self.by_length = defaultdict(list)
        self.by_bridge_length = defaultdict(list)

    def add(self, row: dict) -> None:
        self.keys.add(row["key"])
        self.by_length[len(row["key"])].append(row)
        if row["bridge"]:
            self.by_bridge_length[len(row["bridge"])].append(row)

    def overlaps(self, row: dict) -> bool:
        if row["key"] in self.keys:
            return True
        # A SequenceMatcher ratio >= .88 requires a length ratio >= .88 / (2 - .88).
        n = len(row["key"])
        lower, upper = (n * 11 + 13) // 14, n * 14 // 11
        if any(near_duplicate(row, other) for length in range(lower, upper + 1) for other in self.by_length.get(length, ())):
            return True
        bridge = len(row["bridge"])
        return bridge >= 10 and any(
            other["language"] != row["language"] and near_duplicate(row, other)
            for length in range(max(10, (bridge * 23 + 26) // 27), bridge * 27 // 23 + 1)
            for other in self.by_bridge_length.get(length, ())
        )


def example(text, label, language, source, origin="public", kind="unreviewed", group=None):
    sanitized = (
        " ".join(CONTACT.sub(" ", text).split()) if origin == "public" else text.strip()
    )
    cleaned = preprocess_text(sanitized)
    row = features(cleaned, language)
    if not 12 <= len(row["key"]) or len(cleaned) > 1500:
        return None
    row.update(
        text=sanitized, clean_text=cleaned, label=label, source=source, origin=origin, kind=kind,
        group=group or digest(source, row["key"]),
    )
    return row


def read_historical() -> tuple[dict, DuplicateGuard]:
    result = {}
    guard = DuplicateGuard()
    for split in SPLITS:
        with (HISTORICAL / f"{split}.csv").open(encoding="utf-8-sig", newline="") as stream:
            reader = csv.DictReader(stream, strict=True)
            data = list(reader)
        histogram = Counter()
        rows = []
        for old in data:
            base = features(old["clean_text"], old["language"])
            guard.add(base)
            origin = "synthetic" if old["source"].startswith("synthetic_") else "public"
            histogram[(origin, old["source"], old["language"], old["label"])] += 1
            # Historical validation/test labels are used for the corpus audit only.
            if split == "train":
                rows.append(dict(old, **{k: base[k] for k in ("key", "bridge")}, origin=origin,
                                 kind="unreviewed", group=digest("historical_train", base["key"])))
        result[split] = (rows, histogram)
    return result, guard


def read_french():
    with (ROOT / "data" / "mlma_fr.csv").open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream, strict=True):
            annotation = row["sentiment"]
            if annotation == "normal":
                yield "development", example(row["tweet"], "0", "fr", "public_mlma_fr")
            elif annotation in {"hateful", "abusive", "offensive", "disrespectful"}:
                yield "development", example(row["tweet"], "1", "fr", "public_mlma_fr")
    with (V2 / "toxifrench_official_test.csv").open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream, delimiter=";", strict=True):
            label = {"non": "0", "oui": "1"}[row["literal_conclusion_annotator"]]
            yield "test", example(row["content"], label, "fr", "public_toxifrench_test_fr")


def read_maghreb():
    book = load_workbook(V2 / "MagHate-200K.xlsx", read_only=True, data_only=True)
    try:
        rows = book.active.values
        columns = {name: index for index, name in enumerate(next(rows))}
        for row in rows:
            if row[columns["City"]] != "Tunisia":
                continue
            text = row[columns["Comments_origine"]]
            annotated = row[columns["Multi_Classification"]]
            post = row[columns["Post"]]
            page = row[columns["Page"]]
            if not isinstance(text, str) or not post or not isinstance(annotated, str):
                continue
            label = {"clean": "0", "hate": "1", "insult": "1"}.get(annotated.strip().casefold())
            if label is None:
                continue
            ar = len(ARABIC_LETTERS.findall(text))
            latin = len(LATIN_LETTERS.findall(text))
            if ar >= max(8, 2 * latin):
                language = "aeb-Arab"
            elif ar == 0 and latin >= 10 and ARABIZI_DIGITS.search(text):
                language = "aeb-Latn"
            else:
                continue
            # One Facebook post belongs to one partition, even when scripts are mixed.
            group = digest("maghreb-post", page, post)
            bucket = int(group[:12], 16) % 20
            split = "test" if bucket < 4 else "val" if bucket < 8 else "train"
            yield split, example(text, label, language, "public_maghreb_tunisia_predicted", group=group)
    finally:
        book.close()


def read_synthetic():
    path = Path(__file__).with_name("v2_synthetic.csv")
    with path.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream, strict=True):
            record = example(row["text"], row["label"], row["language"], "synthetic_homefix_v2",
                             origin="synthetic", kind=row["kind"])
            if record is None:
                raise ValueError("Un exemple synthétique est vide ou trop court.")
            yield row["split"], record


def read_tunizi():
    lines = (V2 / "TUNIZI_V1.txt").read_text(encoding="utf-8-sig").splitlines()
    with Path(__file__).with_name("v2_tunizi_annotations.csv").open(encoding="utf-8", newline="") as stream:
        for row in csv.DictReader(stream, strict=True):
            # The original polarity is deliberately discarded. The versioned data hash
            # above ensures the annotation line references still identify the same text.
            text, _, _ = lines[int(row["line"]) - 1].rpartition(";")
            yield "test", example(text, row["label"], "aeb-Latn", "public_tunizi_reannotated",
                                  kind=row["kind"])


def retain_balanced(pool, limit, guard, counts):
    by_label = defaultdict(list)
    for row in pool:
        by_label[row["label"]].append(row)
    for group in by_label.values():
        group.sort(key=lambda row: digest("v2-sample-42", row["group"], row["key"]))
    accepted = {"0": [], "1": []}
    for label in accepted:
        for row in by_label[label]:
            if len(accepted[label]) == limit:
                break
            if guard.overlaps(row):
                counts["doublons ou variantes écartés"] += 1
                continue
            guard.add(row)
            accepted[label].append(row)
    # The sources can be highly imbalanced. Preserve parity for this benchmark.
    aligned = min(map(len, accepted.values()))
    return [row for label in ("0", "1") for row in accepted[label][:aligned]]


def run(fetch: bool):
    hashes = verify_sources(fetch)
    with (ROOT / "data" / "mlma_fr.csv").open("rb") as stream:
        hashes["mlma_fr.csv"] = hashlib.file_digest(stream, "sha256").hexdigest()
    historical, guard = read_historical()
    stats = Counter()
    sources = defaultdict(list)
    labels_by_key = defaultdict(set)
    for reader in (read_french(), read_maghreb(), read_tunizi()):
        for role, row in reader:
            if row is None:
                stats["exemples publics hors critères de longueur"] += 1
                continue
            sources[role, row["source"], row["language"]].append(row)
            labels_by_key[row["key"]].add(row["label"])
    counts = {
        "|".join(key): dict(Counter(row["label"] for row in rows))
        for key, rows in sorted(sources.items())
    }
    conflicts = {key for key, labels in labels_by_key.items() if len(labels) > 1}
    stats["clés publiques avec labels contradictoires"] = len(conflicts)
    for key in sources:
        sources[key] = [row for row in sources[key] if row["key"] not in conflicts]

    splits = {name: [] for name in SPLITS}
    for role, row in sorted(read_synthetic(), key=lambda pair: ("test", "val", "train").index(pair[0])):
        if guard.overlaps(row):
            stats["variantes synthétiques écartées"] += 1
            continue
        guard.add(row)
        splits[role].append(row)
    splits["train"].extend(historical["train"][0])
    for role in ("test", "val", "train"):
        if role == "test":
            key = role, "public_toxifrench_test_fr", "fr"
            splits[role].extend(retain_balanced(sources[key], 120, guard, stats))
            key = role, "public_tunizi_reannotated", "aeb-Latn"
            splits[role].extend(retain_balanced(sources[key], 35, guard, stats))
        else:
            key = "development", "public_mlma_fr", "fr"
            splits[role].extend(retain_balanced(sources[key], 55 if role == "val" else 200, guard, stats))
        for language in ("aeb-Arab", "aeb-Latn"):
            key = role, "public_maghreb_tunisia_predicted", language
            cap = {"test": 55, "val": 45, "train": 175}[role]
            splits[role].extend(retain_balanced(sources[key], cap, guard, stats))

    fingerprints = {}
    for split, rows in splits.items():
        if len({row["label"] for row in rows}) != 2:
            raise ValueError(f"La partition {split} ne couvre pas les deux classes.")
        rows.sort(key=lambda row: digest("v2-output-42", split, row["key"]))
        path = V2 / f"{split}.csv"
        write_csv(path, rows, COLUMNS)
        fingerprints[split] = hashlib.sha256(path.read_bytes()).hexdigest()
    manifest = {
        "source_hashes": hashes, "split_hashes": fingerprints, "source_pool": counts,
        "quality": dict(stats),
        "historical": {
            split: {"|".join(k): n for k, n in sorted(histogram.items())}
            for split, (_, histogram) in historical.items()
        },
        "historical_test_sha256": hashlib.sha256((HISTORICAL / "test.csv").read_bytes()).hexdigest(),
    }
    (V2 / "dataset_manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    for split, rows in splits.items():
        print(split, len(rows), dict(sorted(Counter((r["language"], r["origin"], r["label"]) for r in rows).items())))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Préparer les trois partitions indépendantes de la v2.")
    parser.add_argument("--fetch-public", action="store_true")
    args = parser.parse_args()
    try:
        run(args.fetch_public)
    except (OSError, ValueError, csv.Error) as error:
        parser.exit(1, f"Préparation interrompue · {error}\n")
