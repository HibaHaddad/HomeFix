"""Audit V2 errors and prepare a frozen, separate V3 benchmark."""

import argparse
import csv
import hashlib
import json
import re
from collections import Counter, defaultdict
from itertools import chain
from pathlib import Path

import joblib

from training.prepare_v2 import (
    COLUMNS, SPLITS, V2, DuplicateGuard, digest, example, features, read_french,
    read_historical, read_maghreb, retain_balanced, verify_sources, write_csv,
)
from training.train_v2 import OUTPUT as V2_MODEL_DIR, read_frozen
from training.train_model import MODEL_FILENAME, ROOT

V3 = ROOT / "data" / "v3"
OUTPUT = ROOT / "models" / "v3"
HERE = Path(__file__).resolve().parent
EXPLICIT_ATTACK = re.compile(
    r"\b(connard|abruti|imb[eé]cile|d[eé]bile|cr[eé]tin|sale con|يا غبي|يا بهيم|يا كلب|يا حيوان)\b", re.I,
)
MARKERS = {
    "vocabulaire négatif": re.compile(
        r"\b(nul|nulle|pire|agace|probl[eè]me|d[eé]teste|malaise|dangereux|d[eé]cevant|rat[eé]|"
        r"mauvais|violence|moche|traumatis\w*|خايب|عطب|مشكلة|خايف|mochkell?\w*|5ayeb|kar[dt]ha)\b", re.I,
    ),
    "négation détectable": re.compile(
        r"\b(pas|jamais|aucun\w*|rien|plus|ni|ne|موش|مش|ما|مانيش|mouch|mech|ma|"
        r"(?:ma|me)[\w]{2,}ch)\b|\bn['’]", re.I,
    ),
    "ponctuation expressive": re.compile(r"[!?]{2,}|[!?]\s*$|\.{3,}|…"),
}


def records(path: Path, delimiter=","):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return list(csv.DictReader(stream, delimiter=delimiter, strict=True))


def checksum(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def audit_v2(test):
    review = {int(row["row"]): row for row in records(HERE / "v3_v2_fp_review.csv")}
    model = joblib.load(V2_MODEL_DIR / MODEL_FILENAME)
    inputs = [row["text"] for row in test]
    predictions = model.predict(inputs)
    scores = model.predict_proba(inputs)[:, list(model.classes_).index(1)]
    negatives = [
        (index, row, int(predicted), float(score))
        for index, (row, predicted, score) in enumerate(zip(test, predictions, scores, strict=True), 1)
        if row["label"] == "0"
    ]
    errors = [item for item in negatives if item[2] == 1]
    if set(review) != {item[0] for item in errors}:
        raise ValueError("L’audit manuel ne correspond pas aux faux positifs du test V2 figé.")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    anonymized = []
    for index, row, predicted, score in errors:
        markers = [name for name, pattern in MARKERS.items() if pattern.search(row["clean_text"])]
        anonymized.append({
            "cas": f"FP-{len(anonymized) + 1:03d}",
            "langue": row["language"], "origine": row["origin"],
            "texte_anonymise_reformule": review[index]["redacted_text"],
            "label_reel_v2": row["label"], "score_toxicite": f"{score:.6f}", "prediction_v2": predicted,
            "avis_relecture": {"0": "respectueux", "1": "attaque_probable", "?": "contexte_insuffisant"}[
                review[index]["review_label"]
            ],
            "marqueurs_texte_original": " / ".join(markers),
        })
    write_csv(OUTPUT / "erreurs-V2-anonymisees.csv", anonymized, tuple(anonymized[0]))

    lines = [
        "# Audit anonymisé des faux positifs V2", "",
        f"Le test V2 contient {len(negatives)} commentaires étiquetés 0 et {len(errors)} faux positifs au seuil 0,45.",
        "Le CSV contient une reformulation anonymisée en français de chaque texte, sa graphie d’origine, son label "
        "du corpus, son score et sa prédiction. Les noms, lieux précis et pseudonymes ont été écartés dans les "
        "reformulations. Le CSV omet les identifiants de publication d’origine.",
        "",
        "| Langue | Négatifs dans V2 | FP | Taux de FP | Respectueux en relecture | Attaque probable | Contexte insuffisant |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for lang in ("fr", "aeb-Arab", "aeb-Latn"):
        negatives_count = sum(row["language"] == lang for _, row, _, _ in negatives)
        classifications = Counter(item["avis_relecture"] for item in anonymized if item["langue"] == lang)
        fp_count = sum(classifications.values())
        lines.append(f"| {lang} | {negatives_count} | {fp_count} | {fp_count / negatives_count:.1%} "
                     f"| {classifications['respectueux']} | {classifications['attaque_probable']} "
                     f"| {classifications['contexte_insuffisant']} |")
    lines.extend(["", "| Marqueur exploratoire | Faux positifs | Vrais négatifs |",
                  "| --- | ---: | ---: |"])
    for name, pattern in MARKERS.items():
        flagged = [bool(pattern.search(row["clean_text"])) for _, row, _, _ in errors]
        unflagged = [bool(pattern.search(row["clean_text"])) for _, row, pred, _ in negatives if pred == 0]
        lines.append(f"| {name} | {sum(flagged)}/{len(flagged)} ({sum(flagged)/len(flagged):.1%}) "
                     f"| {sum(unflagged)}/{len(unflagged)} ({sum(unflagged)/len(unflagged):.1%}) |")
    lines.extend([
        "",
        "Les motifs repèrent un vocabulaire limité, certaines négations et la ponctuation expressive. "
        "Leur présence mesure une association descriptive et ne prouve pas une cause de prédiction. "
        "La relecture distingue les critiques factuelles ou sévères de la prestation, les réactions familières "
        "et parfois positives, les citations et les attaques probables dont le label amont paraît discutable.",
        "",
        "En français, les confusions incluent des désaccords, des métaphores sportives et un avis qui signale le mauvais "
        "modèle de store. En arabe tunisien, elles comprennent des compliments et des défauts concrets comme un bruit "
        "persistant ou des vis saillantes. En Arabizi, des félicitations et des demandes anodines sont signalées, "
        "parfois avec un score élevé. Les négations, le registre et les mots critiques s’interprètent en contexte.",
        "",
        "Les décisions de relecture sont provisoires et n’altèrent aucun label du test V2 ni ses résultats de référence.",
        "",
    ])
    (OUTPUT / "audit-erreurs-V2.md").write_text("\n".join(lines), encoding="utf-8", newline="\n")


def reviewed_dev(partitions):
    ledger = {
        (row["split"], int(row["row"])): row
        for row in records(HERE / "v3_dev_label_review.csv")
    }
    used = set()
    counts = Counter()
    output = {}
    for split in ("train", "val"):
        output[split] = []
        for index, row in enumerate(partitions[split], 1):
            key = split, index
            if key in ledger:
                review = ledger[key]
                if review["raw_label"] != row["label"] or review["reviewed_label"] not in {"0", "1"}:
                    raise ValueError(f"Relecture non applicable au cas {key}.")
                used.add(key)
                counts[f"{split}_{'corrigés' if row['label'] != review['reviewed_label'] else 'confirmés'}"] += 1
                row = dict(row, label=review["reviewed_label"])
            elif row["origin"] == "public" and (
                row["clean_text"].endswith(("…", "..."))
                or (row["label"] == "0" and EXPLICIT_ATTACK.search(row["clean_text"]))
            ):
                counts[f"{split}_ambigus_écartés"] += 1
                continue
            output[split].append(row)
    if used != set(ledger):
        raise ValueError("Des décisions du journal n’ont pas été appliquées.")
    return output, counts


def tunizi_holdout():
    data = (V2 / "TUNIZI_V1.txt").read_text(encoding="utf-8-sig").splitlines()
    earlier = {int(row["line"]) for row in records(HERE / "v2_tunizi_annotations.csv")}
    for row in records(HERE / "v3_tunizi_annotations.csv"):
        line = int(row["line"])
        if line in earlier:
            raise ValueError("Une annotation TUNIZI appartient déjà à V2.")
        text, _, _ = data[line - 1].rpartition(";")
        yield example(text, row["label"], "aeb-Latn", "public_tunizi_v3_reannotated", kind=row["kind"])


def prepare(partitions, v2_manifest):
    source_hashes = verify_sources(fetch=False)
    if source_hashes != {key: value for key, value in v2_manifest["source_hashes"].items() if key in source_hashes}:
        raise ValueError("Les fichiers publics ne correspondent pas aux versions vérifiées.")
    _, guard = read_historical()
    groups = set()
    for rows in partitions.values():
        for row in rows:
            guard.add(features(row["clean_text"], row["language"]))
            groups.add(row["group"])
    cleaned, counts = reviewed_dev(partitions)
    cleaned["test"] = []
    order = {"test": 0, "val": 1, "train": 2}
    rows = sorted(records(HERE / "v3_synthetic.csv"), key=lambda row: order[row["split"]])
    for row in rows:
        expected = {"critique": "0", "attack": "1"}.get(row["kind"])
        if row["label"] != expected:
            raise ValueError("Un exemple V3 a un label incompatible avec sa relecture.")
        item = example(row["text"], row["label"], row["language"], "synthetic_homefix_v3",
                       origin="synthetic", kind=row["kind"])
        if item is None or guard.overlaps(item):
            counts["variantes_synthétiques_écartées"] += 1
            continue
        guard.add(item)
        cleaned[row["split"]].append(item)
    pool = defaultdict(list)
    labels = defaultdict(set)
    for role, row in chain(read_french(), read_maghreb()):
        if role != "test" or row is None or row["group"] in groups or row["language"] == "aeb-Latn":
            continue
        pool[row["language"]].append(row)
        labels[row["key"]].add(row["label"])
    conflicts = {key for key, values in labels.items() if len(values) > 1}
    counts["clés_publiques_test_contradictoires_écartées"] = len(conflicts)
    for lang, quota in (("fr", 100), ("aeb-Arab", 60)):
        fresh = [row for row in pool[lang] if row["key"] not in conflicts]
        selected = retain_balanced(fresh, quota, guard, counts)
        if len(selected) != 2 * quota:
            raise ValueError(f"Test insuffisant pour {lang} après contrôle des recouvrements.")
        cleaned["test"].extend(selected)
    for item in tunizi_holdout():
        if item is None or guard.overlaps(item):
            counts["variantes_tunizi_écartées"] += 1
            continue
        guard.add(item)
        cleaned["test"].append(item)

    V3.mkdir(parents=True, exist_ok=True)
    hashes = {}
    for split in SPLITS:
        rows = sorted(cleaned[split], key=lambda row: digest("homefix-v3", split, row["group"], row["clean_text"]))
        path = V3 / f"{split}.csv"
        write_csv(path, rows, COLUMNS)
        hashes[split] = checksum(path)
        print(split, len(rows), dict(sorted(Counter((row["language"], row["origin"], row["label"]) for row in rows).items())),
              flush=True)
    payload = {"split_hashes": hashes, "v2_split_hashes": v2_manifest["split_hashes"],
               "v2_model_sha256": checksum(V2_MODEL_DIR / MODEL_FILENAME), "quality": dict(counts)}
    (V3 / "manifest.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Auditer V2 et préparer les partitions V3 sans entraîner de modèle.")
    parser.add_argument("--audit-only", action="store_true")
    args = parser.parse_args()
    manifest = json.loads((V2 / "dataset_manifest.json").read_text(encoding="utf-8"))
    partitions = {split: read_frozen(split, manifest) for split in SPLITS}
    audit_v2(partitions["test"])
    if not args.audit_only:
        prepare(partitions, manifest)
