"""Choose and evaluate a three-level human-moderation policy without refitting."""

import argparse
import csv
import json
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import joblib
from sklearn.metrics import average_precision_score

from preprocessing import preprocess_text
from moderation import classify_score
from training.prepare_v3 import V3, checksum, records
from training.prepare_v4 import DATA
from training.train_model import MODEL_DIR, MODEL_FILENAME
from training.train_v2 import metrics, probability, validate_disjoint
from training.train_v3 import read_partition


OUTPUT = MODEL_DIR / "v4"
CONFIG = OUTPUT / "decision.json"
MODELS = {version: MODEL_DIR / version / MODEL_FILENAME for version in ("v2", "v3")}
GRID = tuple(index / 100 for index in range(1, 100))
MAX_SIGNAL_FPR = 0.40
MAX_HOLD_FPR = 0.05
MAX_CRITIQUE_HOLD_FPR = 0.05
MIN_HOLD_PRECISION = 0.85
MIN_HOLD_COUNT = 10
LEVELS = ("faible", "intermediaire", "forte")
ACTIONS = {
    "faible": {"publier_texte": True, "signaler_admin": False, "validation_humaine_requise": False,
               "conserver_note": True},
    "intermediaire": {"publier_texte": True, "signaler_admin": True, "validation_humaine_requise": False,
                      "conserver_note": True},
    "forte": {"publier_texte": False, "signaler_admin": True, "validation_humaine_requise": True,
              "conserver_note": True},
}


@dataclass(frozen=True)
class Threshold:
    value: float
    toxicity_recall: float
    precision: float
    fpr: float
    critique_fpr: float
    count: int


def threshold_stats(rows, scores, threshold):
    result = metrics(rows, scores >= threshold)
    return Threshold(threshold, result.recall, result.precision, result.fpr, result.critique_fpr,
                     result.fp + result.tp)


def candidate_rank(pair):
    lower, upper = pair
    return (
        lower.toxicity_recall, upper.toxicity_recall, upper.precision,
        -upper.critique_fpr, -upper.fpr, -lower.fpr, lower.value, upper.value,
    )


def search_thresholds(rows, scores, baseline_recall):
    stats = [threshold_stats(rows, scores, value) for value in GRID]
    low_options = [
        point for point in stats if point.fpr <= MAX_SIGNAL_FPR and point.toxicity_recall >= baseline_recall
    ]
    high_options = [
        point for point in stats if point.fpr <= MAX_HOLD_FPR
        and point.critique_fpr <= MAX_CRITIQUE_HOLD_FPR
        and point.precision >= MIN_HOLD_PRECISION and point.count >= MIN_HOLD_COUNT
    ]
    return max(
        ((lower, upper) for lower in low_options for upper in high_options
         if lower.value < upper.value and 0 < upper.count < lower.count < len(rows)),
        key=candidate_rank, default=None,
    )


def load_models(hashes=None):
    paths = {version: checksum(path) for version, path in MODELS.items()}
    if hashes is not None and paths != hashes:
        raise ValueError("Un modèle sauvegardé a changé après la sélection.")
    return {version: joblib.load(path) for version, path in MODELS.items()}, paths


def load_validation():
    manifest = json.loads((V3 / "manifest.json").read_text(encoding="utf-8"))
    return read_partition("val", manifest), manifest["split_hashes"]["val"]


def select():
    validation, validation_hash = load_validation()
    if not any(row["kind"] == "critique" for row in validation):
        raise ValueError("La validation ne contient aucune critique factuelle annotée.")
    models, hashes = load_models()
    texts = [row["text"] for row in validation]
    baseline = metrics(validation, models["v3"].predict(texts)).recall
    candidates = {
        version: search_thresholds(validation, probability(model, validation), baseline)
        for version, model in models.items()
    }
    feasible = [version for version, pair in candidates.items() if pair is not None]
    if not feasible:
        raise ValueError("Aucune paire de seuils admissible sur la validation V3.")
    version = max(feasible, key=lambda item: candidate_rank(candidates[item]))
    lower, upper = candidates[version]
    config = {
        "version": "V4",
        "source_model": version,
        "model_file": f"../{version}/{MODEL_FILENAME}",
        "lower_threshold": lower.value,
        "upper_threshold": upper.value,
        "validation_sha256": validation_hash,
        "model_sha256": hashes,
        "validation_v3_binary_recall": baseline,
        "constraints": {
            "max_signal_fpr": MAX_SIGNAL_FPR, "max_hold_fpr": MAX_HOLD_FPR,
            "max_critique_hold_fpr": MAX_CRITIQUE_HOLD_FPR,
            "min_hold_precision": MIN_HOLD_PRECISION, "min_hold_count": MIN_HOLD_COUNT,
        },
        "validation_candidates": {
            name: None if pair is None else {"low": vars(pair[0]), "high": vars(pair[1])}
            for name, pair in candidates.items()
        },
        "actions": ACTIONS,
    }
    OUTPUT.mkdir(parents=True, exist_ok=True)
    CONFIG.write_text(json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"{version.upper()} · seuil bas {lower.value:.2f} · seuil haut {upper.value:.2f} · {CONFIG}")


def build_levels(rows, scores, config):
    buckets = {level: Counter() for level in LEVELS}
    for row, score in zip(rows, scores, strict=True):
        level = classify_score(float(score), config["lower_threshold"], config["upper_threshold"])
        buckets[level][row["label"]] += 1
        if row["kind"] == "critique" and row["label"] == "0":
            buckets[level]["critique"] += 1
    return buckets


def level_table(title, levels):
    lines = [
        f"### {title}", "",
        "| Niveau | Avis | Respectueux | Toxiques | Part toxique du niveau | Critiques respectueuses | Lecture des erreurs |",
        "| --- | ---: | ---: | ---: | ---: | ---: | --- |",
    ]
    for level, errors in zip(LEVELS, (
        "toxiques sans signalement", "respectueux signalés, texte publié", "respectueux mis en attente",
    ), strict=True):
        bucket = levels[level]
        total = bucket["0"] + bucket["1"]
        prevalence = f"{bucket['1'] / total:.1%}" if total else "—"
        mistakes = bucket["1"] if level == "faible" else bucket["0"]
        name = "intermédiaire" if level == "intermediaire" else level
        lines.append(f"| {name} | {total} | {bucket['0']} | {bucket['1']} | {prevalence} "
                     f"| {bucket['critique']} | {mistakes} {errors} |")
    return [*lines, ""]


def comparison(rows, models, config):
    texts = [row["text"] for row in rows]
    labels = [int(row["label"]) for row in rows]
    lines = [
        "| Point de décision | Toxiques détectés | Respectueux concernés | Précision | Rappel | FPR | F1 | Critiques concernées | AP |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    source = config["source_model"]
    scores = {name: probability(model, rows) for name, model in models.items()}
    series = [
        (f"{name.upper()} · alerte binaire à {model.threshold:.2f}", model.predict(texts), scores[name])
        for name, model in models.items()
    ]
    series.extend([
        ("V4 · tous les signalements", scores[source] >= config["lower_threshold"], scores[source]),
        ("V4 · mises en attente uniquement", scores[source] >= config["upper_threshold"], scores[source]),
    ])
    for name, predicted, scores_for_ap in series:
        item = metrics(rows, predicted)
        ap = average_precision_score(labels, scores_for_ap)
        lines.append(
            f"| {name} | {item.tp}/{item.tp + item.fn} | {item.fp}/{item.fp + item.tn} "
            f"| {item.precision:.1%} | {item.recall:.1%} | {item.fpr:.1%} | {item.f1:.3f} "
            f"| {item.critique_fp}/{item.critique_count} | {ap:.3f} |"
        )
    return [*lines, ""], scores[source]


def build_report(config, models, validation, test, test_manifest):
    val_comparison, val_scores = comparison(validation, models, config)
    test_comparison, test_scores = comparison(test, models, config)
    lower, upper = config["lower_threshold"], config["upper_threshold"]
    val_levels = build_levels(validation, val_scores, config)
    test_levels = build_levels(test, test_scores, config)
    constraints = config["constraints"]
    lines = [
        "# HomeFix TN · V4 à trois niveaux de suspicion", "",
        f"Modèle sauvegardé réutilisé · **{config['source_model'].upper()}**. "
        f"Seuil bas **{lower:.2f}**, seuil haut **{upper:.2f}**. Les poids du pipeline restent ceux "
        "du modèle sélectionné sur Validation.", "",
        "| Niveau | Intervalle | Traitement prévu pour l’intégration |",
        "| --- | --- | --- |",
        f"| Faible | score < {lower:.2f} | Publication normale |",
        f"| Intermédiaire | {lower:.2f} ≤ score < {upper:.2f} | Publication normale et signalement discret à l’admin |",
        f"| Fort | score ≥ {upper:.2f} | Texte en attente d’une décision humaine et note conservée |", "",
        "La note est conservée dans les trois niveaux. Les actions sont simulées par le module Python. "
        "Le modérateur décide de la publication ou d’une restriction du texte.", "",
        "## Choix des seuils, validation seulement", "",
        f"Sur les {len(validation)} lignes de validation V3, les seuils sont recherchés de 0,01 à 0,99. "
        f"Tout signalement vise au moins le rappel binaire de la V3 ({config['validation_v3_binary_recall']:.1%}) "
        f"et au plus {constraints['max_signal_fpr']:.0%} de faux positifs. Pour les mises en attente, la limite de faux "
        f"positifs globaux est de {constraints['max_hold_fpr']:.0%}, celle sur critiques de "
        f"{constraints['max_critique_hold_fpr']:.0%}, la précision minimale de "
        f"{constraints['min_hold_precision']:.0%}, et le lot doit contenir au moins "
        f"{constraints['min_hold_count']} avis mis en attente. "
        "Parmi les solutions admissibles, priorité au rappel de l’ensemble des signalements, puis à celui "
        "des mises en attente, puis à la précision des mises en attente.", "",
        "| Modèle source | Seuil bas | Seuil haut | Rappel des signalements | Précision des mises en attente | Rappel des mises en attente |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for version, choice in config["validation_candidates"].items():
        if choice is None:
            lines.append(f"| {version.upper()} | non admissible | — | — | — | — |")
        else:
            a, b = choice["low"], choice["high"]
            lines.append(f"| {version.upper()} | {a['value']:.2f} | {b['value']:.2f} "
                         f"| {a['toxicity_recall']:.1%} | {b['precision']:.1%} | {b['toxicity_recall']:.1%} |")
    lines.extend(["", *val_comparison, *level_table("Niveaux sur validation", val_levels)])
    lines.extend([
        "## Comparaison sur le nouveau test indépendant", "",
        f"Le lot comprend **{len(test)} avis**. Il est figé et sa lecture pour les métriques intervient "
        "après sauvegarde de la décision V4. Les exemples, variantes proches vérifiables et groupes connus "
        "des lots V1–V3 ont été exclus de la réserve. Les seuils V2 et V3 restent historiques.",
        "Les alertes binaires servent de comparaison. Seule la ligne « mises en attente » V4 mesure la file "
        "susceptible de retarder une publication. L’AP repose sur les scores continus et reste identique "
        "pour la V4 et son modèle source.", "",
        *test_comparison, *level_table("Niveaux sur le nouveau test", test_levels),
        "### Répartition par langue", "",
        "| Langue | N | Faible / toxiques sans signalement | Intermédiaire / toxiques | Forte / toxiques | Critiques mises en attente |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
    ])
    for language in ("fr", "aeb-Arab", "aeb-Latn"):
        indices = [index for index, row in enumerate(test) if row["language"] == language]
        groups = build_levels([test[index] for index in indices], test_scores[indices], config)
        parts = [f"{counts['0'] + counts['1']} / {counts['1']}" for counts in groups.values()]
        lines.append(f"| {language} | {len(indices)} | {' | '.join(parts)} | {groups['forte']['critique']} |")
    high = metrics(test, test_scores >= upper)
    signal = metrics(test, test_scores >= lower)
    lines.extend([
        "", "### Compromis observés", "",
        f"Le niveau intermédiaire récupère {test_levels['intermediaire']['1']} commentaires toxiques "
        f"et signale {test_levels['intermediaire']['0']} commentaires respectueux dont le texte reste publié. "
        f"Le niveau fort laisse {high.fp} avis respectueux en attente, dont {high.critique_fp} critique(s) "
        "factuelle(s) annotée(s).",
        f"Le taux de faux positifs des mises en attente atteint {high.fpr:.1%} sur le test, contre un plafond "
        f"de {constraints['max_hold_fpr']:.0%} en validation. Pour l’ensemble des signalements, le taux atteint "
        f"{signal.fpr:.1%} contre un plafond de {constraints['max_signal_fpr']:.0%}. "
        f"La précision des mises en attente est de {high.precision:.1%} sur le test. "
        "Les seuils ont été conservés pour rendre cet écart visible.",
        "", "### Limites", "",
        "Les proportions de toxicité se rapportent à un corpus échantillonné, qui ne reproduit pas la "
        "prévalence des avis HomeFix. Les critiques de prestations du test sont fictives. Les labels TUNIZI "
        "ont été attribués par l’assistant sans seconde annotation, le dialecte MAGHREB-HOF est estimé et "
        "les labels ToxiFrench sont en partie issus d’un processus automatisé. Une paraphrase sémantique "
        "sans chevauchement lexical peut échapper au contrôle.",
        "",
        f"Test V4 · SHA-256 `{test_manifest['test_sha256']}`.",
        f"Test historique de 419 commentaires · SHA-256 `{test_manifest['v3_historical_test_sha256']}`.",
        "",
        "[ToxiFrench](https://huggingface.co/datasets/AxelDlv00/ToxiFrench) · "
        "[MAGHREB-HOF](https://zenodo.org/records/20597387) · [TUNIZI](https://github.com/iCompass-ai/TUNIZI)",
        "",
    ])
    return "\n".join(lines)


def evaluate():
    config = json.loads(CONFIG.read_text(encoding="utf-8"))
    validation, validation_hash = load_validation()
    test_manifest = json.loads((DATA / "manifest.json").read_text(encoding="utf-8"))
    if validation_hash != config["validation_sha256"] or validation_hash != test_manifest["v3_validation_sha256"]:
        raise ValueError("La validation ne correspond pas à la décision figée.")
    if checksum(V3 / "test.csv") != test_manifest["v3_historical_test_sha256"]:
        raise ValueError("Le test historique a changé.")
    path = DATA / "test.csv"
    if checksum(path) != test_manifest["test_sha256"]:
        raise ValueError("Le test V4 diffère du fichier figé.")
    test = records(path)
    validate_disjoint((validation, test))
    models, _ = load_models(config["model_sha256"])
    report = build_report(config, models, validation, test, test_manifest)
    path = OUTPUT / "rapport-V4.md"
    path.write_text(report, encoding="utf-8", newline="\n")
    print(path)


def predict(texts):
    config = json.loads(CONFIG.read_text(encoding="utf-8"))
    path = MODELS[config["source_model"]]
    if checksum(path) != config["model_sha256"][config["source_model"]]:
        raise ValueError("Le modèle source diffère du modèle sélectionné.")
    if any(not preprocess_text(text) for text in texts):
        raise ValueError("Un commentaire est vide après prétraitement.")
    model = joblib.load(path)
    positive = list(model.classes_).index(1)
    scores = model.predict_proba(texts)[:, positive]
    out = []
    for score in scores:
        level = classify_score(float(score), config["lower_threshold"], config["upper_threshold"])
        out.append({"score": round(float(score), 6), "suspicion": level, **config["actions"][level]})
    print(json.dumps(out, ensure_ascii=False, indent=2))


def main():
    parser = argparse.ArgumentParser(description="Configurer et évaluer les niveaux de suspicion V4.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("select", help="Calculer les seuils sur validation, puis enregistrer la décision.")
    commands.add_parser("evaluate", help="Comparer les modèles sur le test V4 indépendant.")
    manual = commands.add_parser("predict", help="Afficher les niveaux prévus sans publier de texte.")
    manual.add_argument("texts", nargs="+")
    args = parser.parse_args()
    try:
        if args.command == "select":
            select()
        elif args.command == "evaluate":
            evaluate()
        else:
            predict(args.texts)
    except (OSError, ValueError, csv.Error) as error:
        parser.exit(1, f"V4 interrompue · {error}\n")


if __name__ == "__main__":
    main()
