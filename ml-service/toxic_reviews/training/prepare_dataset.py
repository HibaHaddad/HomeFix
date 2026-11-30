import argparse
import csv
import hashlib
import html
import re
import shutil
import unicodedata
from collections import Counter, defaultdict
from difflib import SequenceMatcher
from pathlib import Path

if __package__:
    from .public_sources import SNAPSHOTS, download_sources, load_public_sources
else:
    from public_sources import SNAPSHOTS, download_sources, load_public_sources


TRAINING_DIR = Path(__file__).resolve().parent
DATA_DIR = TRAINING_DIR.parent / "data"
COLUMNS = ("text", "label", "language", "source")
ANNOTATION_COLUMNS = ("review_id", "decision", "manually_assigned_label", "notes")
ANNOTATION_TEMPLATE = TRAINING_DIR / "annotations.template.csv"
LANGUAGES = ("fr", "aeb-Arab", "aeb-Latn")
LABELS = ("0", "1")
SYNTHETIC = "synthetic_homefix_v1"
SPLITS = {"train": 70, "val": 15, "test": 15}
ARABIC = re.compile(r"[ء-غف-ي]")
LATIN = re.compile(r"[a-z]", re.IGNORECASE)
CONTACT = re.compile(
    r"(?:https?://|www\.)[^\s]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}"
    r"|(?<!\w)@[\w.]+|(?<!\w)(?:\+?\d[ .()-]*){7,}\d(?!\w)"
    r"|[\[<](?:user|url|link|mention)[\]>]",
    re.IGNORECASE,
)
ARABIC_VARIANTS = str.maketrans("أإآٱىةؤئـ", "اااايهوي ")
ARABIZI = str.maketrans(dict(zip(
    "ابتثجحخدذرزسشصضطظعغفقكلمنهويء",
    "abt6j75d4rzscsdtz38f9klmnhwy2",
    strict=True,
)))
NEAR_THRESHOLD = 0.88


def read_csv(path, required):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream, strict=True)
        if not set(required) <= set(reader.fieldnames or ()):
            raise ValueError(f"Colonnes attendues dans {path.name} : {', '.join(required)}")
        for row in reader:
            if None in row or any(row[column] is None for column in required):
                raise ValueError(f"Ligne CSV mal formée dans {path.name}, ligne {reader.line_num}")
            yield row


def write_csv(path, rows, columns=COLUMNS):
    temporary = path.with_suffix(".writing")
    with temporary.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=columns, extrasaction="ignore", lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)
    temporary.replace(path)


def digest(*values):
    return hashlib.sha256("\0".join(map(str, values)).encode("utf-8")).hexdigest()


def normalize_key(text):
    decomposed = unicodedata.normalize("NFKD", text.casefold().translate(ARABIC_VARIANTS))
    return "".join(char for char in decomposed if char.isalnum())


def script_bridge(key):
    key = key.translate(ARABIZI)
    for spelling, replacement in (
        ("kh", "5"), ("gh", "8"), ("ch", "c"), ("sh", "c"),
        ("th", "6"), ("dh", "4"), ("ou", "w"), ("q", "9"),
    ):
        key = key.replace(spelling, replacement)
    key = re.sub(r"[aeiou]", "", key)
    return re.sub(r"(.)\1+", r"\1", key)


def clean_rows(rows, counts):
    result = {}
    for row in rows:
        source = row["source"]
        if row["label"] not in LABELS or row["language"] not in LANGUAGES:
            raise ValueError(f"Label ou langue invalide pour {source}")
        text = unicodedata.normalize("NFC", html.unescape(row["text"]))
        text = "".join(char for char in text if unicodedata.category(char) != "Cf")
        text = "".join(
            " " if unicodedata.category(char) == "Cc" else char for char in text
        )
        sanitized = " ".join(CONTACT.sub(" ", text).split())
        if sanitized != " ".join(text.split()):
            counts["coordonnées, liens ou mentions retirés"] += 1
        key = normalize_key(sanitized)
        alphabet = ARABIC if row["language"] == "aeb-Arab" else LATIN
        if len(key) < 4 or len(sanitized) > 3000 or not alphabet.search(key):
            counts["lignes hors critères de qualité"] += 1
            continue
        review_id = digest(source, row["language"], row["label"], sanitized)
        if review_id in result:
            counts["doublons exacts de la même source"] += 1
            continue
        result[review_id] = dict(
            row, text=sanitized, review_id=review_id, key=key,
            bridge=script_bridge(key) if row["language"].startswith("aeb-") else "",
            initial_label=row["label"], decision="", notes="", disposition="",
        )
    return list(result.values())


def sample_public(rows, seed, per_class, counts):
    groups = defaultdict(list)
    for row in rows:
        groups[row["source"], row["label"]].append(row)
    selected = []
    for source in SNAPSHOTS:
        for label in LABELS:
            records = groups[source, label]
            if not records:
                raise ValueError(f"Aucun exemple admissible de classe {label} pour {source}")
            records.sort(key=lambda row: digest("public-sample", seed, row["review_id"]))
            selected.extend(records[:per_class])
            counts["lignes publiques hors échantillon"] += max(0, len(records) - per_class)
    return selected


def apply_annotations(rows, path, counts):
    if not path.exists():
        return
    by_id = {row["review_id"]: row for row in rows}
    seen = set()
    for entry in read_csv(path, ANNOTATION_COLUMNS):
        review_id = entry["review_id"].strip()
        decision = entry["decision"].strip()
        label = entry["manually_assigned_label"].strip()
        if not re.fullmatch(r"[0-9a-f]{64}", review_id) or review_id in seen:
            raise ValueError(f"Identifiant d'annotation invalide ou répété dans {path.name}")
        if decision not in {"confirm", "correct", "exclude"} or (
            label not in LABELS if decision == "correct" else bool(label)
        ):
            raise ValueError(f"Décision ou label invalide pour {review_id}")
        seen.add(review_id)
        if review_id not in by_id:
            counts["annotations sans candidat dans ce lot"] += 1
            continue
        row = by_id[review_id]
        row.update(decision=decision, notes=entry["notes"])
        if decision == "correct":
            row["label"] = label
        if decision == "exclude":
            row["disposition"] = "manual_exclusion"
        counts[f"annotations {decision}"] += 1


def close_match(first, second, threshold):
    if first == second:
        return True
    if 2 * min(len(first), len(second)) < threshold * (len(first) + len(second)):
        return False
    matcher = SequenceMatcher(None, first, second, autojunk=False)
    if matcher.quick_ratio() < threshold:
        return False
    return max(matcher.ratio(), SequenceMatcher(None, second, first, autojunk=False).ratio()) >= threshold


def near_duplicate(first, second):
    if close_match(first["key"], second["key"], NEAR_THRESHOLD):
        return True
    return (
        first["language"] != second["language"]
        and min(len(first["bridge"]), len(second["bridge"])) >= 10
        and close_match(first["bridge"], second["bridge"], 0.92)
    )


def deduplicate(rows, counts):
    rows = sorted(rows, key=lambda row: (len(row["key"]), row["review_id"]))
    parents = list(range(len(rows)))

    def root(index):
        while parents[index] != index:
            parents[index] = parents[parents[index]]
            index = parents[index]
        return index

    for i, row in enumerate(rows):
        for j in range(i):
            if near_duplicate(row, rows[j]):
                parents[root(i)] = root(j)

    groups = defaultdict(list)
    for index, row in enumerate(rows):
        groups[root(index)].append(row)
    retained = []
    for group in groups.values():
        group_id = min(row["review_id"] for row in group)
        for row in group:
            row["duplicate_group"] = group_id
        group = [row for row in group if row["decision"] != "exclude"]
        if not group:
            continue
        if len({row["label"] for row in group}) > 1:
            for row in group:
                row["disposition"] = "label_conflict"
            counts["lignes écartées pour labels contradictoires"] += len(group)
            continue
        group.sort(key=lambda row: (not row["decision"], row["source"] == SYNTHETIC, row["review_id"]))
        retained.append(group[0])
        group[0]["disposition"] = "retained"
        for duplicate in group[1:]:
            duplicate["disposition"] = "duplicate"
        counts["doublons exacts ou proches écartés"] += len(group) - 1
    return retained


def allocate(weights, target, minimum, reserved):
    total = sum(weights.values())
    result = dict.fromkeys(weights, minimum)
    capacity = sum(size - reserved for size in weights.values())
    if not sum(result.values()) <= target <= capacity:
        raise ValueError("Effectifs insuffisants pour représenter chaque strate dans les trois partitions")
    for _ in range(target - sum(result.values())):
        group = max(
            (key for key in weights if result[key] < weights[key] - reserved),
            key=lambda key: (weights[key] * target - result[key] * total, key),
        )
        result[group] += 1
    return result


def split_rows(rows, seed):
    strata = {(language, label): [] for language in LANGUAGES for label in LABELS}
    for row in rows:
        strata[row["language"], row["label"]].append(row)
    sizes = {key: len(group) for key, group in strata.items()}
    if min(sizes.values()) < 3:
        raise ValueError(f"Au moins trois exemples distincts sont nécessaires par strate : {sizes}")
    targets = {name: len(rows) * percent // 100 for name, percent in SPLITS.items()}
    remainder = len(rows) - sum(targets.values())
    by_remainder = sorted(SPLITS, key=lambda name: -(len(rows) * SPLITS[name] % 100))
    for name in by_remainder[:remainder]:
        targets[name] += 1
    holdout = allocate(sizes, targets["val"] + targets["test"], minimum=2, reserved=1)
    validation = allocate(holdout, targets["val"], minimum=1, reserved=1)

    splits = {name: [] for name in SPLITS}
    for key, group in strata.items():
        by_source = defaultdict(list)
        for row in group:
            by_source[row["source"]].append(row)
        source_sizes = {source: len(members) for source, members in by_source.items()}
        # Keep all sources in each partition whenever the stratum allows it.
        partition_sizes = (len(group) - holdout[key], validation[key], holdout[key] - validation[key])
        reserve_source = int(min(source_sizes.values()) >= 3 and min(partition_sizes) >= len(by_source))
        source_holdout = allocate(source_sizes, holdout[key], minimum=2 * reserve_source, reserved=reserve_source)
        source_val = allocate(source_holdout, validation[key], minimum=reserve_source, reserved=reserve_source)
        for source, members in by_source.items():
            members.sort(key=lambda row: digest("partition", seed, row["review_id"]))
            val_end = source_val[source]
            test_end = source_holdout[source]
            splits["val"].extend(members[:val_end])
            splits["test"].extend(members[val_end:test_end])
            splits["train"].extend(members[test_end:])
    for name, group in splits.items():
        group.sort(key=lambda row: digest(seed, name, row["review_id"]))
    return splits


def verify_splits(splits):
    entries = [(name, row) for name, rows in splits.items() for row in rows]
    if len({row["duplicate_group"] for _, row in entries}) != len(entries):
        raise ValueError("Plusieurs lignes retenues dans un même groupe de doublons")
    for index, (name, row) in enumerate(entries):
        for other_name, other in entries[:index]:
            if name != other_name and near_duplicate(row, other):
                raise ValueError("Doublon entre partitions détecté avant export")


def report_for(splits, seed, counts, fingerprints, skipped, per_class):
    total = sum(map(len, splits.values()))
    lines = [
        "# Rapport de préparation du dataset", "",
        f"**{total} commentaires retenus**, graine **{seed}**. "
        f"Plafond d’échantillonnage public de {per_class} par classe et par source.",
        "Classe 0 = respectueux. Classe 1 = toxique.", "",
        "La répartition est stratifiée par langue et classe, et par source "
        "lorsque les effectifs de la strate le permettent.", "",
        "| Partition | Commentaires | Part réelle | Cible | Classe 0 | Classe 1 |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for name, group in splits.items():
        labels = Counter(row["label"] for row in group)
        lines.append(
            f"| {name} | {len(group)} | {len(group) / total:.2%} | {SPLITS[name]} %"
            f" | {labels['0']} | {labels['1']} |"
        )
    totals = Counter(
        (row["source"], row["language"], row["label"])
        for group in splits.values() for row in group
    )
    lines.extend([
        "", "## Langues, classes et sources", "",
        "| Source | Langue | Classe | Train | Validation | Test | Total |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: |",
    ])
    for (source, language, label), count in sorted(totals.items()):
        by_split = [
            sum((row["source"], row["language"], row["label"]) == (source, language, label) for row in group)
            for group in splits.values()
        ]
        lines.append(f"| {source} | {language} | {label} | {' | '.join(map(str, by_split))} | {count} |")
    lines.extend(["", "## Contrôles", ""])
    lines.extend(f"- {number} — {name}" for name, number in sorted(counts.items()))
    lines.extend(f"- {number} — labels amont écartés pour `{source}`" for source, number in sorted(skipped.items()))
    lines.append("- 0 — paires détectées comme doublons ou variantes proches entre partitions.")
    lines.extend(["", "## Provenance et limites", ""])
    lines.extend(
        f"- `{source}` — extrait public, empreinte SHA-256 `{fingerprint}`."
        for source, fingerprint in sorted(fingerprints.items())
    )
    if fingerprints:
        lines.append("- Les commentaires publics sont des messages de réseaux sociaux ou de forums.")
    lines.extend([
        "- `synthetic_homefix_v1` — avis fictifs générés pour le projet, dont les deux variantes tunisiennes.",
        "- Les annotations sont provisoires tant qu’elles n’ont pas été confirmées "
        "dans le journal manuel. Les seuils de similarité couvrent les variantes de surface.",
        "- Aucune donnée de PostgreSQL n’a été importée.",
    ])
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description="Préparer le corpus local sans entraîner de modèle.")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--fetch-public", action="store_true", help="Télécharger les sources publiques absentes.")
    mode.add_argument("--synthetic-only", action="store_true", help="Utiliser uniquement les exemples fictifs.")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--public-per-class", type=int, default=30)
    parser.add_argument("--output-dir", type=Path, default=DATA_DIR)
    args = parser.parse_args()
    if args.public_per_class < 1:
        parser.error("--public-per-class doit être positif")

    try:
        counts = Counter()
        synthetic_rows = list(read_csv(TRAINING_DIR / "synthetic_examples.csv", COLUMNS))
        if {row["source"] for row in synthetic_rows} != {SYNTHETIC}:
            raise ValueError("La source des avis fictifs doit être synthetic_homefix_v1")
        candidates = clean_rows(synthetic_rows, counts)
        fingerprints, skipped = {}, {}
        if not args.synthetic_only:
            if args.fetch_public:
                download_sources(DATA_DIR)
            public_rows, fingerprints, skipped = load_public_sources(DATA_DIR)
            candidates.extend(sample_public(clean_rows(public_rows, counts), args.seed, args.public_per_class, counts))

        annotations = args.output_dir / "annotations.csv"
        counts["candidats soumis à la relecture"] = len(candidates)
        apply_annotations(candidates, annotations, counts)
        retained = deduplicate(candidates, counts)
        splits = split_rows(retained, args.seed)
        verify_splits(splits)
        counts["candidats retenus sans annotation manuelle"] = sum(not row["decision"] for row in retained)

        args.output_dir.mkdir(parents=True, exist_ok=True)
        if not annotations.exists():
            shutil.copyfile(ANNOTATION_TEMPLATE, annotations)
        for name, rows in splits.items():
            write_csv(args.output_dir / f"{name}.csv", rows)
        write_csv(args.output_dir / "dataset.csv", [row for rows in splits.values() for row in rows])
        queue = sorted(candidates, key=lambda row: (row["disposition"], row["source"], row["language"], row["review_id"]))
        queue_columns = (
            "review_id", "text", "initial_label", "label", "language", "source", "decision",
            "disposition", "duplicate_group", "notes",
        )
        # Make free text beginning with a spreadsheet formula marker display as text.
        queue_view = [
            dict(row, text="'" + row["text"]) if row["text"].startswith(("=", "+", "-", "@")) else row
            for row in queue
        ]
        write_csv(args.output_dir / "annotation_queue.csv", queue_view, queue_columns)
        report = report_for(splits, args.seed, counts, fingerprints, skipped, args.public_per_class)
        (args.output_dir / "dataset_report.md").write_text(report, encoding="utf-8")
    except (OSError, ValueError, csv.Error) as error:
        parser.exit(1, f"Préparation interrompue : {error}\n")
    print(f"{len(retained)} commentaires préparés dans {args.output_dir}")


if __name__ == "__main__":
    main()
