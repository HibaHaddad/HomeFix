"""Train and evaluate HomeFix toxicity classifiers on the fixed CSV partitions."""

import argparse
import csv
from collections import Counter
from dataclasses import dataclass
from html import escape
from itertools import product
from pathlib import Path
from tempfile import TemporaryDirectory

import joblib
import sklearn
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    brier_score_loss,
    confusion_matrix,
    precision_recall_fscore_support,
)
from sklearn.model_selection import StratifiedKFold
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.preprocessing import FunctionTransformer
from sklearn.svm import LinearSVC

from preprocessing import preprocess_comments, preprocess_text


ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data" / "preprocessed"
MODEL_DIR = ROOT / "models"
MODEL_FILENAME = "toxicity_pipeline.joblib"
REQUIRED_COLUMNS = {"text", "clean_text", "label", "language", "source"}
SEED = 42
CALIBRATION_FOLDS = 4
REGULARIZATION = (0.1, 1.0, 10.0)
FAMILIES = ("Logistic Regression", "Linear SVM")

RESPECTFUL_CRITIQUES = (
    ("fr", "Le prix annoncé a été dépassé sans explication et le mur est encore humide."),
    ("fr", "Ce travail est franchement nul. La poignée s'est décrochée le lendemain."),
    ("aeb-Arab", "الخدمة ما كملتش والماء مازال يطيح من السقف."),
    ("aeb-Arab", "ما عجبنيش التصليح، الباب ولى يحك في البلاط."),
    ("aeb-Latn", "Ma 3jebnich el montage, el porte matetsakkarch ba3d el visite."),
    ("aeb-Latn", "El devis 8ali barcha w ma fasserlich 3lech zed essoum."),
)


@dataclass(frozen=True)
class Review:
    text: str
    clean_text: str
    label: int
    language: str
    source: str


@dataclass(frozen=True)
class Metrics:
    accuracy: float
    precision: float
    recall: float
    f1: float
    brier: float
    tn: int
    fp: int
    fn: int
    tp: int

    def cells(self) -> str:
        return (
            f"{self.accuracy:.3f} | {self.precision:.3f} | {self.recall:.3f} | "
            f"{self.f1:.3f} | {self.brier:.3f} | {self.tn}/{self.fp}/{self.fn}/{self.tp}"
        )


@dataclass(frozen=True)
class Evaluation:
    metrics: Metrics
    predictions: list[int]
    scores: list[float]


@dataclass(frozen=True)
class Candidate:
    family: str
    character_features: bool
    c: float
    pipeline: Pipeline
    validation: Evaluation

    @property
    def features(self) -> str:
        return "mots (1–2) + caractères (3–5)" if self.character_features else "mots (1–2)"

    @property
    def rank(self) -> tuple[float, float, float]:
        metrics = self.validation.metrics
        return metrics.f1, metrics.precision, metrics.accuracy


def read_reviews(path: Path, minimum_per_class: int = 1) -> list[Review]:
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream, strict=True)
        columns = reader.fieldnames or []
        if not REQUIRED_COLUMNS.issubset(columns) or len(set(columns)) != len(columns):
            raise ValueError(f"Colonnes d’entrée invalides dans {path.name}")
        reviews = []
        for row in reader:
            if (
                None in row or None in row.values() or row["label"] not in {"0", "1"}
                or not row["clean_text"] or not row["language"] or not row["source"]
            ):
                raise ValueError(f"Ligne invalide dans {path.name}, ligne {reader.line_num}")
            if preprocess_text(row["text"]) != row["clean_text"]:
                raise ValueError(f"Prétraitement incohérent dans {path.name}, ligne {reader.line_num}")
            reviews.append(Review(
                row["text"], row["clean_text"], int(row["label"]), row["language"], row["source"],
            ))
    counts = Counter(review.label for review in reviews)
    if min(counts[0], counts[1]) < minimum_per_class:
        raise ValueError(
            f"{path.name} insuffisant : {counts[0]} classe 0 et {counts[1]} classe 1. "
            f"Au moins {minimum_per_class} exemples par classe sont nécessaires."
        )
    return reviews


def validate_partition(name: str, reviews: list[Review], seen: set[str]) -> None:
    texts = {review.clean_text for review in reviews}
    if len(texts) != len(reviews):
        raise ValueError(f"Doublons de texte prétraité dans {name}")
    if seen.intersection(texts):
        raise ValueError(f"Textes prétraités communs à {name} et à une autre partition")
    seen.update(texts)


def build_pipeline(family: str, character_features: bool, c: float) -> Pipeline:
    words = TfidfVectorizer(ngram_range=(1, 2), token_pattern=r"(?u)\b\w+\b", sublinear_tf=True)
    features = words
    if character_features:
        features = FeatureUnion([
            ("words", words),
            ("characters", TfidfVectorizer(analyzer="char", ngram_range=(3, 5), sublinear_tf=True)),
        ])
    if family == "Logistic Regression":
        classifier = LogisticRegression(C=c, max_iter=2000)
    else:
        classifier = LinearSVC(C=c, dual="auto", max_iter=10_000, random_state=SEED)
    # Include TF-IDF in every training fold so the out-of-fold scores used for
    # calibration are independent of the corresponding validation folds.
    estimator = Pipeline([("tfidf", features), ("classifier", classifier)])
    calibrated = CalibratedClassifierCV(
        estimator,
        method="sigmoid",
        cv=StratifiedKFold(n_splits=CALIBRATION_FOLDS, shuffle=True, random_state=SEED),
        ensemble=False,
    )
    return Pipeline([
        ("preprocessing", FunctionTransformer(preprocess_comments)),
        ("calibrated_classifier", calibrated),
    ])


def measure(labels: list[int], predictions: list[int], scores: list[float]) -> Metrics:
    precision, recall, f1, _ = precision_recall_fscore_support(
        labels, predictions, average="binary", pos_label=1, zero_division=0,
    )
    tn, fp, fn, tp = confusion_matrix(labels, predictions, labels=[0, 1]).ravel()
    return Metrics(
        accuracy_score(labels, predictions), precision, recall, f1,
        brier_score_loss(labels, scores, pos_label=1),
        int(tn), int(fp), int(fn), int(tp),
    )


def evaluate(pipeline: Pipeline, partition: list[Review]) -> Evaluation:
    texts = [review.text for review in partition]
    labels = [review.label for review in partition]
    predictions = pipeline.predict(texts).tolist()
    toxic_column = pipeline.classes_.tolist().index(1)
    scores = pipeline.predict_proba(texts)[:, toxic_column].tolist()
    return Evaluation(measure(labels, predictions, scores), predictions, scores)


def train_candidates(train: list[Review], validation: list[Review]) -> list[Candidate]:
    texts = [review.text for review in train]
    labels = [review.label for review in train]
    candidates = []
    for family, character_features, c in product(FAMILIES, (False, True), REGULARIZATION):
        pipeline = build_pipeline(family, character_features, c)
        pipeline.fit(texts, labels)
        validation_result = evaluate(pipeline, validation)
        candidates.append(Candidate(family, character_features, c, pipeline, validation_result))
    return candidates


def markdown_cell(value: str) -> str:
    return escape(" ".join(value.split()), quote=False).replace("|", "&#124;").replace("`", "&#96;")


def false_positives_section(partition: list[Review], evaluation: Evaluation) -> list[str]:
    cases = [
        (review, score)
        for review, prediction, score in zip(partition, evaluation.predictions, evaluation.scores, strict=True)
        if review.label == 0 and prediction == 1
    ]
    if not cases:
        return ["Aucun faux positif observé.", ""]
    totals = Counter((review.language, review.source) for review, _ in cases)
    near_threshold = sum(score < 0.55 for _, score in cases)
    return [
        f"**{len(cases)}** faux positifs parmi les {evaluation.metrics.tn + evaluation.metrics.fp} exemples de classe 0.",
        ", ".join(f"{language} · {source} ({count})" for (language, source), count in sorted(totals.items())),
        f"{near_threshold} faux positif(s) à moins de 0,05 au-dessus du seuil de décision de 0,5.",
        "",
        "| Langue | Source | Score | Texte prétraité |",
        "| --- | --- | ---: | --- |",
        *(
            f"| {markdown_cell(review.language)} | {markdown_cell(review.source)} | {score:.3f}"
            f" | {markdown_cell(review.clean_text)} |"
            for review, score in sorted(cases, key=lambda case: -case[1])
        ),
        "",
    ]


def critique_diagnostics(winner: Candidate, seen: set[str]) -> list[str]:
    texts = [text for _, text in RESPECTFUL_CRITIQUES]
    if seen.intersection(preprocess_comments(texts)):
        return ["Exemples additionnels ignorés car au moins un texte existe déjà dans les partitions.", ""]
    predictions = winner.pipeline.predict(texts)
    scores = winner.pipeline.predict_proba(texts)[:, winner.pipeline.classes_.tolist().index(1)]
    return [
        "Six exemples fictifs évalués uniquement après sélection du pipeline. "
        "Ils décrivent le prix ou la qualité de la prestation et portent tous la classe attendue 0.",
        "",
        f"**{sum(int(prediction) == 1 for prediction in predictions)} sur {len(texts)}** ont été classés toxiques.",
        "",
        "| Langue | Critique | Classe prédite | Score |",
        "| --- | --- | ---: | ---: |",
        *(
            f"| {language} | {markdown_cell(text)} | {prediction} | {score:.3f} |"
            for (language, text), prediction, score in zip(RESPECTFUL_CRITIQUES, predictions, scores, strict=True)
        ),
        "",
    ]


def build_report(
    train: list[Review], validation: list[Review], test: list[Review],
    candidates: list[Candidate], winner: Candidate, final: Evaluation, seen: set[str],
) -> str:
    metric_columns = "Accuracy | Precision (1) | Recall (1) | F1 (1) | Brier | VN/FP/FN/VP"
    lines = [
        "# Rapport d’entraînement des détecteurs de toxicité", "",
        f"Scikit-learn {sklearn.__version__}, Joblib {joblib.__version__}, graine {SEED}. "
        "Classe positive 1 (toxique).", "",
        "| Partition | Taille | Classe 0 | Classe 1 |",
        "| --- | ---: | ---: | ---: |",
    ]
    for name, reviews in (("Train", train), ("Validation", validation), ("Test final", test)):
        counts = Counter(review.label for review in reviews)
        lines.append(f"| {name} | {len(reviews)} | {counts[0]} | {counts[1]} |")
    lines.extend([
        "",
        "Le script vérifie que les colonnes `clean_text` concordent avec le prétraitement intégré "
        "et que les partitions ne partagent aucun texte prétraité identique.",
        "Les ajustements du TF-IDF, des classificateurs et de la calibration sigmoïde utilisent uniquement "
        f"Train. La calibration utilise des prédictions hors pli issues de {CALIBRATION_FOLDS} plis stratifiés "
        "internes à Train et le TF-IDF est recalculé dans chaque pli. Le classificateur final utilise tout Train.",
        "Validation sert à choisir la famille, la représentation et C. Le seuil est fixé à 0,5 et le script "
        "ouvre Test après la sélection. Brier mesure l’erreur quadratique des probabilités sur le lot.",
        "",
        "## Comparaison sur la validation", "",
        f"| Famille | N-grammes | C | {metric_columns} |",
        "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ])
    for candidate in candidates:
        mark = " **retenu**" if candidate is winner else ""
        lines.append(
            f"| {candidate.family}{mark} | {candidate.features} | {candidate.c:g}"
            f" | {candidate.validation.metrics.cells()} |"
        )
    lines.extend([
        "",
        f"**Pipeline choisi** · {winner.family}, {winner.features}, C = {winner.c:g}. "
        f"Son F1 toxique de validation est de **{winner.validation.metrics.f1:.3f}**.",
        "Le classement maximise d’abord le F1 de la classe toxique, puis sa précision et l’accuracy. "
        "En cas d’égalité complète, l’ordre de la grille départage par famille (Logistic Regression en premier), "
        "puis par représentation (mots seuls en premier) et enfin par C croissant.",
        "",
        "## Évaluation finale du pipeline choisi", "",
        f"| Lot | {metric_columns} |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
        f"| Test | {final.metrics.cells()} |", "",
        "La matrice de confusion se lit par lignes de vérité terrain et colonnes de prédiction "
        "dans l’ordre 0, 1.", "",
        "| Réel / Prédit | Respectueux (0) | Toxique (1) |",
        "| --- | ---: | ---: |",
        f"| Respectueux (0) | {final.metrics.tn} | {final.metrics.fp} |",
        f"| Toxique (1) | {final.metrics.fn} | {final.metrics.tp} |", "",
        "## Résultats de test par langue", "",
        f"| Langue | Taille | {metric_columns} |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ])
    for language in sorted({review.language for review in test}):
        indices = [index for index, review in enumerate(test) if review.language == language]
        metrics = measure(
            [test[index].label for index in indices], [final.predictions[index] for index in indices],
            [final.scores[index] for index in indices],
        )
        lines.append(f"| {markdown_cell(language)} | {len(indices)} | {metrics.cells()} |")
    lines.extend([
        "", "## Faux positifs sur la validation", "",
        *false_positives_section(validation, winner.validation),
        "## Faux positifs sur le test final", "",
        *false_positives_section(test, final),
        "## Contrôle ciblé des critiques négatives respectueuses", "",
        *critique_diagnostics(winner, seen),
        "## Portée des résultats", "",
        "Ce petit corpus sert de référence initiale. Les labels restent à valider manuellement. "
        "Les données tunisiennes en alphabet arabe et en Arabizi sont synthétiques. "
        "Les données publiques françaises viennent de forums et de réseaux sociaux. "
        "Les métriques et les scores calibrés sur Train ne permettent pas d’estimer la performance "
        "sur de vrais avis HomeFix ni la fiabilité des probabilités en production.",
        "",
    ])
    return "\n".join(lines)


def run(data_dir: Path, model_dir: Path) -> tuple[Candidate, Evaluation]:
    for split in ("train", "val", "test"):
        path = data_dir / f"{split}.csv"
        if not path.is_file():
            raise ValueError(f"Partition manquante · {path}. Exécuter le prétraitement de l’étape 3.")

    train = read_reviews(data_dir / "train.csv", minimum_per_class=CALIBRATION_FOLDS)
    validation = read_reviews(data_dir / "val.csv")
    seen = set()
    validate_partition("Train", train, seen)
    validate_partition("Validation", validation, seen)

    candidates = train_candidates(train, validation)
    winner = max(candidates, key=lambda candidate: candidate.rank)

    test = read_reviews(data_dir / "test.csv")
    validate_partition("Test", test, seen)
    final = evaluate(winner.pipeline, test)
    report = build_report(train, validation, test, candidates, winner, final, seen)

    model_dir.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix=".training-", dir=model_dir) as directory:
        staging = Path(directory)
        joblib.dump(winner.pipeline, staging / MODEL_FILENAME, compress=3)
        (staging / "training_report.md").write_text(report, encoding="utf-8", newline="\n")
        for path in staging.iterdir():
            path.replace(model_dir / path.name)
    return winner, final


def main() -> None:
    parser = argparse.ArgumentParser(description="Entraîner les détecteurs de toxicité sur Train.")
    parser.add_argument("--data-dir", type=Path, default=DATA_DIR)
    parser.add_argument("--model-dir", type=Path, default=MODEL_DIR)
    args = parser.parse_args()
    try:
        winner, final = run(args.data_dir, args.model_dir)
    except (OSError, csv.Error, ValueError) as error:
        parser.exit(1, f"Entraînement interrompu · {error}\n")
    print(f"{winner.family}, C={winner.c:g}, {winner.features}")
    print(f"F1 validation={winner.validation.metrics.f1:.3f} | F1 test final={final.metrics.f1:.3f}")
    print(f"Pipeline et rapport dans {args.model_dir}")


if __name__ == "__main__":
    main()
