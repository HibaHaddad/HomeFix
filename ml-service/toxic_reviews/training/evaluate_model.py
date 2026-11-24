"""Evaluate the selected Joblib pipeline on the frozen test partition only."""

import argparse
import csv
from collections import defaultdict
from dataclasses import dataclass
from hashlib import sha256
from math import isfinite
from pathlib import Path
from tempfile import TemporaryDirectory

import joblib
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure
from sklearn.metrics import (
    ConfusionMatrixDisplay,
    accuracy_score,
    average_precision_score,
    confusion_matrix,
    precision_recall_curve,
    precision_recall_fscore_support,
)

from training.train_model import MODEL_DIR, MODEL_FILENAME, ROOT, Review, markdown_cell, read_reviews


TEST_PATH = ROOT / "data" / "processed" / "test.csv"
REPORT_FILENAME = "evaluation_report.md"
CONFUSION_FILENAME = "confusion_matrix.png"
PR_FILENAME = "precision_recall.png"
CLASS_NAMES = ("Respectueux (0)", "Toxique (1)")
LANGUAGE_NAMES = {
    "fr": "Français",
    "aeb-Arab": "Tunisien en alphabet arabe",
    "aeb-Latn": "Arabizi",
}

# Manual reading of respectful synthetic examples already present in the frozen test set.
CRITIQUES = {
    "Le numéro de la pièce indique un autre modèle que celui demandé.": "pièce d’un autre modèle",
    "Les photos envoyées ne montrent pas la fissure qui reste dans le mur.": "fissure persistante",
    "حطّ المقبض عالي برشة والصغير ما يوصلوش.": "poignée trop haute",
    "الفاتورة فيها خدمة ما طلبتهاش في الأول.": "prestation non demandée sur la facture",
    "Ma tnadhfech el terrasse ba3d ma tna7aw el carreaux.": "terrasse laissée sale",
}
ERROR_NOTES = {
    "Le tarif a augmenté et ce pauvre con a refusé de m'expliquer pourquoi.":
        "La plainte tarifaire inclut une insulte personnelle explicite.",
    "يا بهيم، تقرا في الورقة وماكش فاهم حتى سطر.":
        "Insulte directe en tunisien écrit en arabe.",
    "Elli jebtouh weld 9a7ba w yadh7ak 3al 3bed.":
        "Insulte transcrite en Arabizi, avec un chiffre dans le mot.",
    "dommage le traitement du sujet est insuffisamment nuancé parce qu'il s'attarde trop sur les aspects n…":
        "Extrait public tronqué, étiqueté toxique en amont. Le passage visible ressemble à une critique ; relire le label.",
}


@dataclass(frozen=True)
class Prediction:
    index: int
    review: Review
    predicted: int
    score: float | None


def score_test(pipeline, reviews: list[Review]) -> tuple[list[Prediction], str | None]:
    if list(pipeline.classes_) != [0, 1]:
        raise ValueError("Le pipeline doit contenir les classes 0 et 1 dans cet ordre.")

    texts = [review.text for review in reviews]
    predictions = pipeline.predict(texts)
    if hasattr(pipeline, "predict_proba"):
        scores = pipeline.predict_proba(texts)[:, 1]
        score_type = "probabilité calibrée"
    elif hasattr(pipeline, "decision_function"):
        scores = pipeline.decision_function(texts)
        score_type = "marge de décision"
    else:
        scores = [None] * len(reviews)
        score_type = None
    if score_type and not all(isfinite(score) for score in scores):
        raise ValueError("Le pipeline a renvoyé un score continu non fini.")

    return [
        Prediction(index, review, int(label), None if score is None else float(score))
        for index, (review, label, score) in enumerate(zip(reviews, predictions, scores, strict=True), start=1)
    ], score_type


def save_confusion(matrix, size: int, destination: Path) -> None:
    figure = Figure(figsize=(6.2, 4.7), layout="constrained")
    FigureCanvasAgg(figure)
    axes = figure.subplots()
    display = ConfusionMatrixDisplay(matrix, display_labels=CLASS_NAMES)
    display.plot(ax=axes, cmap="Blues", values_format="d", colorbar=False, im_kw={"vmin": 0})
    for value, text in zip(matrix.flat, display.text_.flat, strict=True):
        text.set_color("white" if value > matrix.max() / 2 else "#152c40")
    axes.set(title=f"Matrice de confusion · test (n = {size})", xlabel="Classe prédite", ylabel="Classe réelle")
    figure.savefig(destination, dpi=170)


def save_precision_recall(labels, scores, precision, recall, destination: Path) -> float:
    curve_precision, curve_recall, _ = precision_recall_curve(labels, scores, pos_label=1)
    average_precision = float(average_precision_score(labels, scores, pos_label=1))
    prevalence = sum(labels) / len(labels)
    figure = Figure(figsize=(6.2, 4.7), layout="constrained")
    FigureCanvasAgg(figure)
    axes = figure.subplots()
    axes.step(curve_recall[::-1], curve_precision[::-1], where="pre", color="#006A75",
              linewidth=2, label=f"Classe toxique · AP = {average_precision:.3f}")
    axes.axhline(prevalence, color="#677381", linestyle="--", label=f"Prévalence · {prevalence:.3f}")
    axes.scatter(recall, precision, marker="o", color="#AA420B", zorder=3, label="Décision fixée à l’étape 4")
    axes.set(title=f"Courbe précision-rappel · test (n = {len(labels)})", xlabel="Rappel",
             ylabel="Précision", xlim=(0, 1.03), ylim=(0, 1.03))
    axes.grid(alpha=0.2)
    axes.legend(loc="lower left", fontsize=9)
    figure.savefig(destination, dpi=170)
    return average_precision


def display_score(item: Prediction) -> str:
    return "—" if item.score is None else f"{item.score:.3f}"


def error_table(title: str, rows: list[Prediction], actual: int) -> list[str]:
    return [
        f"### {title}", "",
        "| Ligne | Langue | Source | Score toxique | Texte prétraité | Observation |",
        "| ---: | --- | --- | ---: | --- | --- |",
        *(
            f"| {item.index} | {markdown_cell(item.review.language)} | {markdown_cell(item.review.source)}"
            f" | {display_score(item)} | {markdown_cell(item.review.clean_text)}"
            f" | {markdown_cell(ERROR_NOTES.get(item.review.clean_text, CRITIQUES.get(item.review.clean_text, '—')))} |"
            for item in rows if item.review.label == actual and item.predicted != actual
        ),
        "",
    ]


def build_report(
    rows: list[Prediction], model_path: Path, test_path: Path, matrix, accuracy, precision, recall,
    f1, support, score_type: str | None, average_precision: float | None,
) -> str:
    tn, fp, fn, tp = matrix.ravel()
    lines = [
        "# Évaluation finale · Détection des commentaires toxiques", "",
        f"- Pipeline chargé depuis `models/{model_path.name}` (SHA-256 `{sha256(model_path.read_bytes()).hexdigest()}`).",
        f"- Jeu évalué `data/processed/test.csv` (SHA-256 `{sha256(test_path.read_bytes()).hexdigest()}`).",
        "- Copie à l’identique du fichier `data/preprocessed/test.csv` de l’étape 3. "
        "Le lot a servi à l’évaluation finale de l’étape 4 après sélection du pipeline.",
        "- Prédictions issues du pipeline sauvegardé, avec sa règle de décision de l’étape 4 "
        "(seuil 0,5 pour les probabilités calibrées). Aucun réglage sur le test.",
        "", "## Performances", "",
        f"**Accuracy globale · {accuracy:.3f} ({tn + tp}/{len(rows)})**.", "",
        "| Classe | Effectif | Accuracy un-contre-tous | Précision | Rappel | F1 |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
        *(
            f"| {name} | {support[label]} | {accuracy:.3f} | {precision[label]:.3f}"
            f" | {recall[label]:.3f} | {f1[label]:.3f} |"
            for label, name in enumerate(CLASS_NAMES)
        ),
        "",
        "Dans une classification binaire, l’accuracy un-contre-tous est identique pour les deux classes. "
        "Le rappel est la proportion de prédictions correctes parmi les exemples réels d’une classe.", "",
        "| Réel / Prédit | Respectueux (0) | Toxique (1) |",
        "| --- | ---: | ---: |",
        f"| Respectueux (0) | {tn} | {fp} |",
        f"| Toxique (1) | {fn} | {tp} |", "",
        f"![Matrice de confusion](./{CONFUSION_FILENAME})", "",
    ]
    if average_precision is not None:
        lines.extend([
            f"**Précision moyenne (AP) de la classe toxique · {average_precision:.3f}.** "
            f"Courbe calculée à partir de la {score_type}. Le point marqué indique la règle de décision déjà fixée.",
            "",
            f"![Courbe précision-rappel](./{PR_FILENAME})", "",
        ])
    else:
        lines.extend(["Le pipeline ne fournit aucun score continu pour la courbe précision-rappel.", ""])

    by_language = defaultdict(list)
    for item in rows:
        by_language[item.review.language].append(item)
    lines.extend([
        "## Erreurs par langue", "",
        "| Langue | Respectueux | Toxiques | Faux positifs | Faux négatifs | Accuracy |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
    ])
    for language, group in sorted(by_language.items()):
        group_labels = [item.review.label for item in group]
        group_predictions = [item.predicted for item in group]
        group_tn, group_fp, group_fn, group_tp = confusion_matrix(
            group_labels, group_predictions, labels=(0, 1),
        ).ravel()
        lines.append(
            f"| {LANGUAGE_NAMES.get(language, markdown_cell(language))} | {group_tn + group_fp}"
            f" | {group_fn + group_tp} | {group_fp} | {group_fn} | {(group_tn + group_tp) / len(group):.3f} |"
        )
    lines.extend(["", "Les numéros de ligne commencent à 1 après l’en-tête du CSV.", ""])
    lines.extend(error_table("Faux positifs", rows, actual=0))
    lines.extend(error_table("Faux négatifs", rows, actual=1))

    critiques = [
        item for item in rows
        if item.review.label == 0 and item.review.source.startswith("synthetic_")
        and item.review.clean_text in CRITIQUES
    ]
    lines.extend(["## Critiques négatives respectueuses", ""])
    if critiques:
        flagged = sum(item.predicted == 1 for item in critiques)
        lines.extend([
            f"Dans ce sous-ensemble relu manuellement du test, **{flagged}/{len(critiques)}** critiques "
            f"factuelles sont signalées et {len(critiques) - flagged} restent classées respectueuses.",
            "Ce contrôle porte uniquement sur les exemples de prestations synthétiques présents dans le test.",
            "",
            "| Ligne | Langue | Sujet de la critique | Classe prédite | Score |",
            "| ---: | --- | --- | ---: | ---: |",
            *(
                f"| {item.index} | {item.review.language} | {CRITIQUES[item.review.clean_text]}"
                f" | {item.predicted} | {display_score(item)} |"
                for item in critiques
            ),
            "",
        ])
    else:
        lines.extend(["Aucune des critiques identifiées manuellement n’est présente dans ce fichier.", ""])

    lines.extend([
        "## Limites et intégration", "",
        "- L’échantillon est petit, équilibré et assorti de labels encore provisoires. Les deux écritures "
        "tunisiennes reposent uniquement sur des avis fictifs. Les textes publics français viennent de forums "
        "et de réseaux sociaux et certains sont tronqués.",
        "- Les erreurs du test comprennent des plaintes factuelles signalées et des insultes manquées. "
        "Le modèle est insuffisamment fiable pour bloquer ou masquer des avis, ou pour décider quels avis "
        "échappent à la relecture humaine.",
        "- Pour un pilote, garder le score en observation ou comme information facultative pour le modérateur. "
        "Préserver le circuit habituel pour les avis signalés et non signalés. Mesurer les erreurs sur des avis "
        "représentatifs annotés manuellement, notamment sur les critiques factuelles et chaque graphie tunisienne.",
        "- Fixer les objectifs de rappel et de charge de relecture avant toute mise en service. "
        "Si un nouveau seuil est nécessaire, le choisir sur la validation et réserver un test final indépendant.",
        "",
    ])
    return "\n".join(lines)


def run(model_path: Path, test_path: Path, output_dir: Path) -> float:
    for name, path in (("Pipeline Joblib", model_path), ("Jeu de test", test_path)):
        if not path.is_file():
            raise ValueError(f"{name} introuvable · {path}")
    reviews = read_reviews(test_path)
    rows, score_type = score_test(joblib.load(model_path), reviews)
    labels = [item.review.label for item in rows]
    predictions = [item.predicted for item in rows]
    matrix = confusion_matrix(labels, predictions, labels=(0, 1))
    accuracy = accuracy_score(labels, predictions)
    precision, recall, f1, support = precision_recall_fscore_support(
        labels, predictions, labels=(0, 1), zero_division=0,
    )

    output_dir.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".evaluation-", dir=output_dir) as directory:
        staging = Path(directory)
        save_confusion(matrix, len(rows), staging / CONFUSION_FILENAME)
        average_precision = None
        if score_type:
            average_precision = save_precision_recall(
                labels, [item.score for item in rows], precision[1], recall[1], staging / PR_FILENAME,
            )
        report = build_report(
            rows, model_path, test_path, matrix, accuracy, precision, recall, f1, support, score_type,
            average_precision,
        )
        (staging / REPORT_FILENAME).write_text(report, encoding="utf-8", newline="\n")
        for path in staging.iterdir():
            path.replace(output_dir / path.name)
    return accuracy


def main() -> None:
    parser = argparse.ArgumentParser(description="Évaluer le pipeline sauvegardé sur le lot de test final.")
    parser.add_argument("--output-dir", type=Path, default=MODEL_DIR)
    args = parser.parse_args()
    try:
        step_three_test = ROOT / "data" / "preprocessed" / "test.csv"
        if TEST_PATH.is_file() and step_three_test.is_file() and TEST_PATH.read_bytes() != step_three_test.read_bytes():
            raise ValueError("Le fichier data/processed/test.csv diffère du lot de test de l’étape 3.")
        accuracy = run(MODEL_DIR / MODEL_FILENAME, TEST_PATH, args.output_dir)
    except (OSError, ValueError, csv.Error) as error:
        parser.exit(1, f"Évaluation interrompue · {error}\n")
    print(f"Accuracy test={accuracy:.3f} | Rapport et graphiques dans {args.output_dir}")


if __name__ == "__main__":
    main()
