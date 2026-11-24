"""Select a high-precision moderation candidate on V3 validation only."""

import csv
import json
from collections import Counter
from dataclasses import dataclass
from itertools import product
from pathlib import Path

import joblib
from sklearn.calibration import CalibratedClassifierCV
from sklearn.frozen import FrozenEstimator
from sklearn.model_selection import FixedThresholdClassifier, StratifiedGroupKFold, cross_validate

from preprocessing import preprocess_text
from training.prepare_v3 import COLUMNS, OUTPUT, SPLITS, V2, V2_MODEL_DIR, V3, checksum
from training.train_model import MODEL_FILENAME, SEED
from training.train_v2 import Result, make_estimator, metrics, probability, validate_disjoint

MIN_RECALL = 0.60
MAX_FPR = 0.25
MAX_CRITIQUE_FPR = 0.20
THRESHOLDS = [step / 100 for step in range(30, 96)]
WEIGHTS = {"uniforme": None, "équilibrée": "balanced", "respectueux ×1,8": {0: 1.8, 1: 1.0}}


@dataclass(frozen=True)
class Candidate:
    family: str
    features: str
    c: float
    weighting: str
    calibrated: CalibratedClassifierCV
    cv: dict
    threshold: float | None
    validation: Result | None


def read_partition(name: str, manifest: dict):
    path = V3 / f"{name}.csv"
    if checksum(path) != manifest["split_hashes"][name]:
        raise ValueError(f"La partition V3 {name} diffère de son empreinte figée.")
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream, strict=True)
        if tuple(reader.fieldnames or ()) != COLUMNS:
            raise ValueError(f"Schéma non reconnu dans {path.name}.")
        rows = list(reader)
    if {row["label"] for row in rows} != {"0", "1"} or any(
        not row["group"] or row["clean_text"] != preprocess_text(row["text"]) for row in rows
    ):
        raise ValueError(f"Données incohérentes dans {path.name}.")
    return rows


def rank(result: Result) -> tuple[float, float, float, float]:
    return result.precision, -result.critique_fpr, -result.fpr, result.f1


def admissible_threshold(scores, validation):
    accepted = []
    for threshold in THRESHOLDS:
        result = metrics(validation, scores >= threshold)
        if result.recall >= MIN_RECALL and result.fpr <= MAX_FPR and result.critique_fpr <= MAX_CRITIQUE_FPR:
            accepted.append((threshold, result))
    if not accepted:
        return None, None
    return max(accepted, key=lambda choice: (*rank(choice[1]), choice[0]))


def select(train, validation):
    texts = [row["text"] for row in train]
    labels = [int(row["label"]) for row in train]
    strata = [f"{row['language']}-{row['label']}" for row in train]
    groups = [row["group"] for row in train]
    folds = list(StratifiedGroupKFold(n_splits=4, shuffle=True, random_state=SEED).split(texts, strata, groups))
    if any(len({labels[index] for index in fold}) != 2 for pair in folds for fold in pair):
        raise ValueError("Un pli de train ne couvre pas les deux classes.")
    if not any(row["kind"] == "critique" for row in validation):
        raise ValueError("La validation ne contient aucune critique factuelle annotée.")

    candidates = []
    for family, feature_set, c, weighting in product(
        ("Logistic Regression", "Linear SVM"), ("mots", "caractères", "mots + caractères"),
        (0.25, 2.0), WEIGHTS,
    ):
        estimator = make_estimator(family, feature_set, c)
        estimator.set_params(classifier__class_weight=WEIGHTS[weighting])
        cv = cross_validate(estimator, texts, labels, cv=folds, error_score="raise",
                            scoring=("precision", "recall", "f1"))
        calibrated = CalibratedClassifierCV(estimator, method="sigmoid", cv=folds, ensemble=False)
        calibrated.fit(texts, labels)
        threshold, outcome = admissible_threshold(probability(calibrated, validation), validation)
        candidates.append(Candidate(family, feature_set, c, weighting, calibrated, cv, threshold, outcome))
        status = "aucun seuil admissible" if outcome is None else (
            f"seuil {threshold:.2f}, précision {outcome.precision:.3f}, rappel {outcome.recall:.3f}"
        )
        print(f"{family} / {feature_set} / C={c:g} / {weighting} · {status}", flush=True)
    feasible = [candidate for candidate in candidates if candidate.validation is not None]
    if not feasible:
        raise ValueError("Aucun seuil n’atteint les objectifs de rappel et de faux positifs sur validation.")
    winner = max(feasible, key=lambda item: (*rank(item.validation), item.cv["test_f1"].mean()))
    return candidates, winner


def metrics_row(name: str, outcome: Result) -> str:
    negatives = outcome.tn + outcome.fp
    positives = outcome.fn + outcome.tp
    criticism = f"{outcome.critique_fp}/{outcome.critique_count}" if outcome.critique_count else "—"
    return (
        f"| {name} | {negatives + positives} | {outcome.fp}/{negatives} | {outcome.fpr:.2%} "
        f"| {outcome.precision:.3f} | {outcome.recall:.3f} | {outcome.f1:.3f} "
        f"| {criticism} | {outcome.tn}/{outcome.fp}/{outcome.fn}/{outcome.tp} |"
    )


def compare(lines, title, rows, previous, current):
    lines.extend([
        f"### {title}", "",
        "| Modèle | N | Faux positifs | Taux FP | Précision (1) | Rappel (1) | F1 (1) "
        "| Critiques signalées | VN/FP/FN/VP |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
        metrics_row("V2", metrics(rows, previous)), metrics_row("V3", metrics(rows, current)), "",
    ])


def describe_counts(lines, data):
    lines.extend([
        "| Partition | Origine | Langue | Classe 0 | Classe 1 | Critiques fortes |",
        "| --- | --- | --- | ---: | ---: | ---: |",
    ])
    for split, rows in data.items():
        counts = Counter((row["origin"], row["language"], row["label"]) for row in rows)
        critiques = Counter((row["origin"], row["language"]) for row in rows if row["kind"] == "critique")
        for origin, lang in sorted({key[:2] for key in counts}):
            lines.append(f"| {split} | {origin} | {lang} | {counts[origin, lang, '0']} "
                         f"| {counts[origin, lang, '1']} | {critiques[origin, lang]} |")
    lines.append("")


def build_report(manifest, train, validation, test, candidates, winner, val_old, val_new, test_old, test_new):
    lines = [
        "# HomeFix TN · V3 axée sur la réduction des faux positifs", "",
        "Le test V2 de 460 commentaires reste figé. Ses 93 faux positifs sont documentés dans "
        "[l’audit](./audit-erreurs-V2.md) et [le CSV anonymisé](./erreurs-V2-anonymisees.csv). "
        "Les reformulations de cet audit ne figurent dans aucun lot de développement V3.", "",
        "## Données et contrôle des labels", "",
        f"Train {len(train)}, validation {len(validation)}, test indépendant {len(test)}. "
        "Les nouveaux scénarios synthétiques ont été relus individuellement par l’assistant avant l’ajustement. "
        "Ils distinguent le jugement sévère sur une prestation, y compris les formulations familières, "
        "des attaques personnelles directes ou mêlées à une plainte.",
        "",
        "Dans le développement V2, un contrôle cible les fins tronquées et certaines insultes explicites "
        "portant le label 0. Les cas tranchés figurent dans le journal de relecture ; les autres cas repérés "
        "restent hors des lots V3. Ce contrôle ciblé ne valide pas tous les labels hérités.",
        "",
    ]
    lines.extend(f"- `{name}` · {count}" for name, count in sorted(manifest["quality"].items()))
    lines.append("")
    describe_counts(lines, dict(train=train, validation=validation, test=test))
    lines.extend([
        "Le test contient des lignes ToxiFrench et MAGHREB-HOF inutilisées dans V1/V2, des lignes TUNIZI inédites "
        "relues par l’assistant, et des scénarios fictifs distincts. Les publications MAGHREB-HOF déjà présentes dans "
        "V2 sont refusées. Les textes anciens, ainsi que les textes des trois nouveaux lots, passent une vérification "
        "des doublons normalisés, variants lexicaux proches et translittérations détectables. "
        "Les paraphrases sémantiques et les regroupements sans identifiant peuvent échapper à ce contrôle.",
        "",
        "## Sélection sur développement", "",
        "La validation croisée à quatre plis est stratifiée par langue et classe, groupée par publication lorsque "
        "connue. Le TF-IDF et le classificateur sont réappris dans chaque pli. Les probabilités sont calibrées "
        "par méthode sigmoïde à partir de prédictions hors pli de Train.",
        "",
        f"La grille balaye les seuils de {THRESHOLDS[0]:.2f} à {THRESHOLDS[-1]:.2f}. Sur Validation, un seuil est admissible "
        f"si le rappel toxique est d’au moins {MIN_RECALL:.0%}, le taux de faux positifs global d’au plus {MAX_FPR:.0%} "
        f"et le taux de critiques respectueuses signalées d’au plus {MAX_CRITIQUE_FPR:.0%}. "
        "La priorité est la précision toxique, puis les erreurs sur critiques, le taux FP et le F1. "
        "Le F1 de validation croisée départage les configurations encore à égalité.",
        "",
        "| Modèle | TF-IDF | C | Poids | CV précision | CV rappel | CV F1 ± écart-type | "
        "Seuil | Précision val | Rappel val | F1 val | Taux FP val | Taux FP critiques val |",
        "| --- | --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ])
    for item in candidates:
        val = item.validation
        cells = (
            f"{item.threshold:.2f} | {val.precision:.3f} | {val.recall:.3f} | {val.f1:.3f} "
            f"| {val.fpr:.2%} | {val.critique_fpr:.2%}" if val else "— | — | — | — | — | —"
        )
        best = " **retenu**" if item is winner else ""
        lines.append(
            f"| {item.family}{best} | {item.features} | {item.c:g} | {item.weighting} "
            f"| {item.cv['test_precision'].mean():.3f} | {item.cv['test_recall'].mean():.3f} "
            f"| {item.cv['test_f1'].mean():.3f} ± {item.cv['test_f1'].std():.3f} | {cells} |"
        )
    lines.extend([
        "",
        f"Modèle retenu · **{winner.family}, {winner.features}, C={winner.c:g}, "
        f"pondération {winner.weighting}, seuil {winner.threshold:.2f}**.", "",
    ])
    compare(lines, "Validation au point de décision", validation, val_old, val_new)
    lines.extend([
        "## Évaluation nouvelle et indépendante", "",
        "Les prédictions V2 utilisent le seuil historique 0,45. Les deux pipelines sont comparés sur les mêmes lignes. "
        "Le test a été ouvert après la sauvegarde du modèle et du seuil sélectionnés en validation.", "",
    ])
    compare(lines, "Ensemble du test", test, test_old, test_new)
    for field, values in (("language", ("fr", "aeb-Arab", "aeb-Latn")), ("origin", ("public", "synthetic"))):
        for value in values:
            indices = [index for index, row in enumerate(test) if row[field] == value]
            if indices:
                compare(lines, value, [test[index] for index in indices], test_old[indices], test_new[indices])

    old, new = metrics(test, test_old), metrics(test, test_new)
    lines.extend([
        "## Compromis et limites", "",
        f"Sur ce test, les faux positifs passent de **{old.fp} à {new.fp}** et les faux négatifs de "
        f"**{old.fn} à {new.fn}**. La précision toxique passe de **{old.precision:.2%} à {new.precision:.2%}** "
        f"et le rappel de **{old.recall:.2%} à {new.recall:.2%}**.",
        f"Parmi {new.critique_count} critiques respectueuses annotées, V2 en signale {old.critique_fp} et V3 "
        f"en signale {new.critique_fp}. Ces critiques mêlent scénarios synthétiques et quelques textes publics TUNIZI.",
        "",
        "Le rappel minimal est une contrainte de validation. Les résultats finaux mesurent la généralisation de ce "
        "point de décision. Le lot reste un mélange de discussions publiques, de labels hérités et de scénarios fictifs. "
        "Le dialecte MAGHREB-HOF est estimé, la relecture TUNIZI n’a pas de seconde annotation indépendante et les "
        "effectifs Arabizi restent limités. La précision dépend aussi de la prévalence réelle de la toxicité. "
        "Conserver la relecture humaine et mesurer le coût des avis manqués avant tout filtrage.",
        "",
        f"Empreinte SHA-256 du test V3 · `{manifest['split_hashes']['test']}`.",
        f"Empreinte SHA-256 du test historique V2 · `{manifest['v2_split_hashes']['test']}`.",
        "",
    ])
    return "\n".join(lines)


def main():
    manifest = json.loads((V3 / "manifest.json").read_text(encoding="utf-8"))
    for split in SPLITS:
        if checksum(V2 / f"{split}.csv") != manifest["v2_split_hashes"][split]:
            raise ValueError(f"La partition historique V2 {split} a changé.")
    baseline_path = V2_MODEL_DIR / MODEL_FILENAME
    if checksum(baseline_path) != manifest["v2_model_sha256"]:
        raise ValueError("Le modèle historique V2 a changé.")
    train, validation = (read_partition(name, manifest) for name in ("train", "val"))
    validate_disjoint((train, validation))
    candidates, winner = select(train, validation)
    final_model = FixedThresholdClassifier(
        FrozenEstimator(winner.calibrated), threshold=winner.threshold, response_method="predict_proba",
    )
    decision = {
        "family": winner.family, "features": winner.features, "C": winner.c,
        "weighting": winner.weighting, "threshold": winner.threshold, "validation_sha256": manifest["split_hashes"]["val"],
    }
    OUTPUT.mkdir(parents=True, exist_ok=True)
    joblib.dump(final_model, OUTPUT / MODEL_FILENAME, compress=3)
    (OUTPUT / "decision.json").write_text(json.dumps(decision, ensure_ascii=False, indent=2), encoding="utf-8")

    test = read_partition("test", manifest)
    validate_disjoint((train, validation, test))
    baseline = joblib.load(baseline_path)
    val_inputs = [row["text"] for row in validation]
    test_inputs = [row["text"] for row in test]
    report = build_report(
        manifest, train, validation, test, candidates, winner,
        baseline.predict(val_inputs), final_model.predict(val_inputs),
        baseline.predict(test_inputs), final_model.predict(test_inputs),
    )
    (OUTPUT / "amelioration-V3.md").write_text(report, encoding="utf-8", newline="\n")
    print(f"Rapport · {OUTPUT / 'amelioration-V3.md'}", flush=True)


if __name__ == "__main__":
    main()
