"""Freeze an evaluation-only corpus disjoint from the previous releases."""

import json
from collections import Counter, defaultdict
from itertools import chain
from pathlib import Path

from training.prepare_v2 import (
    COLUMNS, SPLITS, V2, digest, example, features, read_french, read_historical,
    read_maghreb, retain_balanced, verify_sources, write_csv,
)
from training.prepare_v3 import HERE, V3, checksum, records
from training.train_model import ROOT
from training.train_v2 import read_frozen
from training.train_v3 import read_partition

DATA = ROOT / "data" / "v4"


def build_test():
    v2_manifest = json.loads((V2 / "dataset_manifest.json").read_text(encoding="utf-8"))
    v3_manifest = json.loads((V3 / "manifest.json").read_text(encoding="utf-8"))
    source_hashes = verify_sources(fetch=False)
    if any(v2_manifest["source_hashes"].get(name) != hash_value for name, hash_value in source_hashes.items()):
        raise ValueError("Une source publique a changé depuis la V2.")
    _, guard = read_historical()
    seen_groups = set()
    for split in SPLITS:
        for row in chain(read_frozen(split, v2_manifest), read_partition(split, v3_manifest)):
            guard.add(features(row["clean_text"], row["language"]))
            seen_groups.add(row["group"])

    test = []
    omitted = Counter()

    def add(row):
        if row is None or guard.overlaps(row) or row["group"] in seen_groups:
            omitted["exemples réservés écartés après contrôle"] += 1
            return
        guard.add(row)
        test.append(row)

    for row in records(HERE / "v4_synthetic_test.csv"):
        add(example(row["text"], row["label"], row["language"], "synthetic_homefix_v4_test",
                    origin="synthetic", kind=row["kind"]))

    earlier_arabizi = {
        int(row["line"]) for version in ("v2", "v3")
        for row in records(HERE / f"{version}_tunizi_annotations.csv")
    }
    tunizi = (V2 / "TUNIZI_V1.txt").read_text(encoding="utf-8-sig").splitlines()
    for review in records(HERE / "v4_tunizi_annotations.csv"):
        line = int(review["line"])
        if line in earlier_arabizi:
            raise ValueError("Une ligne TUNIZI a déjà été utilisée.")
        text, _, _ = tunizi[line - 1].rpartition(";")
        add(example(text, review["label"], "aeb-Latn", "public_tunizi_v4_reannotated"))

    pool = defaultdict(list)
    labels = defaultdict(set)
    for role, row in chain(read_french(), read_maghreb()):
        if role != "test" or row is None or row["group"] in seen_groups or row["language"] == "aeb-Latn":
            continue
        pool[row["language"]].append(row)
        labels[row["key"]].add(row["label"])
    conflicts = {key for key, values in labels.items() if len(values) > 1}
    omitted["clés avec labels contradictoires dans la réserve"] = len(conflicts)
    for lang, quota in (("fr", 60), ("aeb-Arab", 45)):
        selected = retain_balanced([row for row in pool[lang] if row["key"] not in conflicts], quota, guard, omitted)
        if len(selected) != 2 * quota:
            raise ValueError(f"Réserve indépendante insuffisante pour {lang}.")
        test.extend(selected)

    counts = Counter((row["language"], row["label"]) for row in test)
    if any(counts[language, label] < 8 for language in ("fr", "aeb-Arab", "aeb-Latn") for label in ("0", "1")):
        raise ValueError("Une langue ou une classe est insuffisamment représentée.")
    test.sort(key=lambda row: digest("homefix-v4-heldout", row["group"], row["clean_text"]))
    DATA.mkdir(parents=True, exist_ok=True)
    destination = DATA / "test.csv"
    write_csv(destination, test, COLUMNS)
    manifest = {
        "test_sha256": checksum(destination),
        "v3_validation_sha256": v3_manifest["split_hashes"]["val"],
        "v3_historical_test_sha256": v3_manifest["split_hashes"]["test"],
        "v2_historical_test_sha256": v2_manifest["split_hashes"]["test"],
        "quality": dict(omitted),
    }
    (DATA / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Test V4 figé · {len(test)} lignes · {destination}", flush=True)


if __name__ == "__main__":
    build_test()
