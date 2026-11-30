"""Apply the same NLP normalization to the three existing CSV partitions."""

import argparse
import csv
import json
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory

from preprocessing import PreprocessingResult, inspect_preprocessing, preprocess_text


DEFAULT_DATA_DIR = Path(__file__).resolve().parents[1] / "data"
SPLITS = ("train", "val", "test")
REQUIRED_COLUMNS = {"text", "label", "language", "source"}


@dataclass
class Partition:
    columns: list[str]
    rows: list[tuple[dict[str, str], PreprocessingResult]]


def read_partition(path: Path) -> Partition:
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream, strict=True)
        columns = reader.fieldnames or []
        if (
            not REQUIRED_COLUMNS.issubset(columns)
            or len(columns) != len(set(columns))
            or "clean_text" in columns
        ):
            raise ValueError(f"Schéma d’entrée invalide dans {path.name}")
        rows = []
        for row in reader:
            if None in row or None in row.values() or row["label"] not in {"0", "1"}:
                raise ValueError(f"Ligne invalide dans {path.name}, ligne {reader.line_num}")
            result = inspect_preprocessing(row["text"])
            rows.append((row, result))
    return Partition(columns, rows)


def summary_row(name: str, rows: list[tuple[dict[str, str], PreprocessingResult]]) -> str:
    count = len(rows)
    changed = sum(row["text"] != result.clean_text for row, result in rows)
    empty = sum(not result.clean_text for _, result in rows)
    unicode_rows = sum(result.unicode_changed for _, result in rows)
    noise = sum(result.noise_removed for _, result in rows)
    urls = sum(result.urls_removed for _, result in rows)
    spaces = sum(result.spacing_changed for _, result in rows)
    before = sum(len(row["text"]) for row, _ in rows)
    after = sum(len(result.clean_text) for _, result in rows)
    mean_before = f"{before / count:.2f}" if count else "—"
    mean_after = f"{after / count:.2f}" if count else "—"
    return (
        f"| {name} | {count} | {changed} | {empty} | {unicode_rows} | {noise} | {urls}"
        f" | {spaces} | {mean_before} | {mean_after} |"
    )


def append_example(report: list[str], title: str, before: str, after: str) -> None:
    report.extend([
        f"**{title}**", "", "```text",
        f"Avant  {json.dumps(before, ensure_ascii=False)}",
        f"Après  {json.dumps(after, ensure_ascii=False)}",
        "```", "",
    ])


def build_report(partitions: dict[str, Partition]) -> str:
    all_rows = [item for partition in partitions.values() for item in partition.rows]
    languages = defaultdict(list)
    clean_text_splits = defaultdict(set)
    for split, partition in partitions.items():
        for row, result in partition.rows:
            languages[row["language"]].append((row, result))
            if result.clean_text:
                clean_text_splits[result.clean_text].add(split)
    collisions = sum(len(splits) > 1 for splits in clean_text_splits.values())

    table_header = [
        "| Groupe | Lignes | Textes modifiés | Textes nettoyés vides | Lignes Unicode modifiées |"
        " Caractères parasites retirés | URL retirées | Lignes avec espaces normalisés |"
        " Longueur moyenne avant | Longueur moyenne après |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    report = [
        "# Rapport de prétraitement NLP", "",
        "Chaque CSV conserve le texte source, les labels, les langues, les sources et l’ordre des lignes.",
        "Les compteurs Unicode et espaces peuvent concerner la même ligne. Les longueurs sont en caractères.",
        "Les données d’entrée ont déjà été nettoyées en partie lors de la préparation du corpus.", "",
        "## Par partition", "", *table_header,
        *(summary_row(split, partition.rows) for split, partition in partitions.items()),
        summary_row("Total", all_rows), "",
        "## Par langue", "", *table_header,
        *(summary_row(language, rows) for language, rows in sorted(languages.items())), "",
        f"**Textes nettoyés identiques présents dans plusieurs partitions** · {collisions} texte(s) non vide(s).",
        "Le contrôle compare les valeurs exactes de `clean_text`. Les affectations suivent les CSV d’entrée.", "",
        "## Avant et après, exemples du corpus synthétique", "",
    ]
    for language, rows in sorted(languages.items()):
        synthetic = [(row, result) for row, result in rows if row["source"].startswith("synthetic_")]
        if synthetic:
            row, result = max(synthetic, key=lambda item: item[0]["text"] != item[1].clean_text)
            append_example(report, f"{language} · classe {row['label']}", row["text"], result.clean_text)

    report.extend(["## Cas illustratifs hors corpus", ""])
    examples = {
        "Français, critique avec négation et URL": "Je n’aime  pas ce retard. https://example.org/panne",
        "Tunisien, négation et insulte avec forme de présentation": "ﻣﺎ تصلحش يا غـبي!",
        "Arabizi, chiffres et ponctuation": "Ma ٣andekch   7atta 7a9!",
    }
    for title, before in examples.items():
        append_example(report, title, before, preprocess_text(before))
    return "\n".join(report)


def preprocess_partitions(input_dir: Path, output_dir: Path) -> None:
    if input_dir.resolve() == output_dir.resolve():
        raise ValueError("Le dossier de sortie doit être distinct du dossier des CSV d’origine")

    # Check all three sources before publishing any result.
    partitions = {split: read_partition(input_dir / f"{split}.csv") for split in SPLITS}
    report = build_report(partitions)
    output_dir.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".preprocessing-", dir=output_dir) as staging_dir:
        staging = Path(staging_dir)
        for split, partition in partitions.items():
            with (staging / f"{split}.csv").open("w", encoding="utf-8", newline="") as stream:
                writer = csv.DictWriter(stream, fieldnames=[*partition.columns, "clean_text"])
                writer.writeheader()
                writer.writerows(
                    dict(row, clean_text=result.clean_text) for row, result in partition.rows
                )
        (staging / "preprocessing_report.md").write_text(report, encoding="utf-8", newline="\n")
        for file in staging.iterdir():
            file.replace(output_dir / file.name)


def main() -> None:
    parser = argparse.ArgumentParser(description="Prétraiter les trois partitions sans entraîner de modèle.")
    parser.add_argument("--input-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument("--output-dir", type=Path)
    args = parser.parse_args()
    output_dir = args.output_dir or args.input_dir / "preprocessed"
    try:
        preprocess_partitions(args.input_dir, output_dir)
    except (OSError, ValueError, csv.Error) as error:
        parser.exit(1, f"Prétraitement interrompu · {error}\n")
    print(f"CSV et rapport écrits dans {output_dir}")


if __name__ == "__main__":
    main()
