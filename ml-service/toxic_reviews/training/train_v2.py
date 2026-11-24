"""Compare candidates on development data and evaluate the frozen v2 model."""

import csv
import hashlib
import json
from collections import Counter
from dataclasses import dataclass
from itertools import product
from pathlib import Path

import joblib
import numpy as np
from sklearn.calibration import CalibratedClassifierCV
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.frozen import FrozenEstimator
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    average_precision_score, confusion_matrix, precision_recall_fscore_support,
)
from sklearn.model_selection import FixedThresholdClassifier, StratifiedGroupKFold, cross_validate
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.preprocessing import FunctionTransformer
from sklearn.svm import LinearSVC

from preprocessing import preprocess_comments, preprocess_text
from training.prepare_v2 import COLUMNS, SPLITS, V2
from training.train_model import MODEL_DIR, MODEL_FILENAME, SEED


OUTPUT = MODEL_DIR / "v2"
CV_FOLDS = 4
FPR_LIMIT = 0.30
CRITIQUE_FPR_LIMIT = 0.25
THRESHOLDS = (*[round(step / 100, 2) for step in range(25, 91, 5)], 1.0)


@dataclass(frozen=True)
class Result:
    precision: float
    recall: float
    f1: float
    accuracy: float
    tn: int
    fp: int
    fn: int
    tp: int
    critique_count: int
    critique_fp: int

    @property
    def fpr(self):
        return self.fp / (self.fp + self.tn) if self.fp + self.tn else 0.0

    @property
    def critique_fpr(self):
        return self.critique_fp / self.critique_count if self.critique_count else 0.0

    def cells(self):
        return (f"{self.tn + self.fp + self.fn + self.tp} | {self.accuracy:.3f} | {self.precision:.3f}"
                f" | {self.recall:.3f} | {self.f1:.3f} | {self.tn}/{self.fp}/{self.fn}/{self.tp}")


def read_frozen(split, manifest):
    path = V2 / f"{split}.csv"
    if hashlib.sha256(path.read_bytes()).hexdigest() != manifest["split_hashes"][split]:
        raise ValueError(f"La partition {split} diffère du manifeste.")
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream, strict=True)
        if tuple(reader.fieldnames or ()) != COLUMNS:
            raise ValueError(f"Schéma inattendu dans {path.name}.")
        rows = list(reader)
    if {r["label"] for r in rows} != {"0", "1"} or any(
        preprocess_text(r["text"]) != r["clean_text"] or not r["group"] for r in rows
    ):
        raise ValueError(f"Données invalides dans {path.name}.")
    return rows


def validate_disjoint(partitions):
    seen_groups = set()
    seen_texts = set()
    for rows in partitions:
        groups = {r["group"] for r in rows}
        texts = {r["clean_text"] for r in rows}
        if len(texts) != len(rows) or groups & seen_groups or texts & seen_texts:
            raise ValueError("Texte ou groupe en commun entre partitions.")
        seen_groups.update(groups)
        seen_texts.update(texts)


def make_features(representation):
    word = TfidfVectorizer(ngram_range=(1, 2), token_pattern=r"(?u)\b\w+\b", min_df=2, sublinear_tf=True)
    char = TfidfVectorizer(analyzer="char", ngram_range=(3, 5), min_df=2, sublinear_tf=True)
    if representation == "mots":
        return word
    if representation == "caractères":
        return char
    return FeatureUnion([("mots", word), ("caracteres", char)])


def make_estimator(family, representation, c):
    classifier = (
        LogisticRegression(C=c, max_iter=2000)
        if family == "Logistic Regression"
        else LinearSVC(C=c, dual="auto", max_iter=10000, random_state=SEED)
    )
    return Pipeline([
        ("preprocessing", FunctionTransformer(preprocess_comments)),
        ("tfidf", make_features(representation)),
        ("classifier", classifier),
    ])


def metrics(rows, predictions):
    labels = [int(row["label"]) for row in rows]
    precision, recall, f1, _ = precision_recall_fscore_support(
        labels, predictions, average="binary", pos_label=1, zero_division=0,
    )
    tn, fp, fn, tp = map(int, confusion_matrix(labels, predictions, labels=(0, 1)).ravel())
    critiques = [pred for row, pred in zip(rows, predictions, strict=True) if row["kind"] == "critique"]
    return Result(precision, recall, f1, (tn + tp) / len(rows), tn, fp, fn, tp, len(critiques), sum(critiques))


def probability(pipeline, rows):
    scores = pipeline.predict_proba([row["text"] for row in rows])[:, list(pipeline.classes_).index(1)]
    if not np.isfinite(scores).all():
        raise ValueError("Score non fini.")
    return scores


def select(train, validation):
    texts = [row["text"] for row in train]
    labels = [int(row["label"]) for row in train]
    groups = [row["group"] for row in train]
    strata = [row["language"] + "-" + row["label"] for row in train]
    folds = list(StratifiedGroupKFold(n_splits=CV_FOLDS, shuffle=True, random_state=SEED).split(
        texts, strata, groups,
    ))
    if any(len({labels[i] for i in fold}) != 2 for pair in folds for fold in pair):
        raise ValueError("Un pli de validation croisée ne couvre pas les deux classes.")
    if not any(row["kind"] == "critique" for row in validation):
        raise ValueError("La validation ne contient aucune critique factuelle pour choisir le seuil.")

    candidates = []
    for family, representation, c in product(
        ("Logistic Regression", "Linear SVM"), ("mots", "caractères", "mots + caractères"), (0.25, 2.0),
    ):
        estimator = make_estimator(family, representation, c)
        cv = cross_validate(
            estimator, texts, labels, cv=folds,
            scoring=("precision", "recall", "f1", "accuracy"), error_score="raise",
        )
        calibrated = CalibratedClassifierCV(estimator, method="sigmoid", cv=folds, ensemble=False)
        calibrated.fit(texts, labels)
        scores = probability(calibrated, validation)
        admissible = []
        for threshold in THRESHOLDS:
            outcome = metrics(validation, scores >= threshold)
            if outcome.fpr <= FPR_LIMIT and outcome.critique_fpr <= CRITIQUE_FPR_LIMIT:
                admissible.append((threshold, outcome))
        if not admissible:
            continue
        threshold, outcome = max(admissible, key=lambda pair: rank(pair[1]))
        candidates.append((family, representation, c, calibrated, cv, threshold, outcome))
        print(f"{family} / {representation} / C={c:g} · CV F1={cv['test_f1'].mean():.3f}"
              f" · val F1={outcome.f1:.3f} · seuil={threshold:.2f}", flush=True)

    if not candidates:
        raise ValueError("Aucune configuration ne respecte les contraintes de faux positifs sur la validation.")
    winner = max(candidates, key=lambda candidate: (
        *rank(candidate[6]), candidate[4]["test_f1"].mean(),
    ))
    return candidates, winner


def rank(result):
    return result.f1, result.precision, -result.critique_fp, -result.fp


def compare_rows(lines, name, rows, old, new, old_probs, new_probs):
    header = "| Série | n | Accuracy | Précision (1) | Rappel (1) | F1 (1) | VN/FP/FN/VP | AP (1) |"
    lines.extend([f"#### {name}", "", header,
                  "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"])
    labels = [int(row["label"]) for row in rows]
    for title, predictions, scores in (("v1", old, old_probs), ("v2", new, new_probs)):
        outcome = metrics(rows, predictions)
        ap = average_precision_score(labels, scores) if len(set(labels)) == 2 else float("nan")
        lines.append(f"| {title} | {outcome.cells()} | {ap:.3f} |")
    lines.append("")


def report(manifest, train, validation, test, candidates, winner, past_pred, new_pred, past_prob, new_prob):
    family, representation, c, _, _, threshold, outcome = winner
    lines = [
        "# Amélioration de la détection de toxicité · HomeFix TN", "",
        "## Audit du corpus historique", "",
        "| Origine | Source | Langue | Classe 0 | Classe 1 |",
        "| --- | --- | --- | ---: | ---: |",
    ]
    historic = Counter()
    for part in manifest["historical"].values():
        historic.update(part)
    for key in sorted({tuple(key.split("|")[:3]) for key in historic}):
        stem = "|".join(key)
        lines.append(f"| {' | '.join(key)} | {historic[stem + '|0']} | {historic[stem + '|1']} |")
    lines.extend([
        "",
        "Le lot historique compte 240 textes, 120 par classe. Les 80 commentaires tunisiens sont fictifs. "
        "Le rapport de préparation historique indique 26 doublons exacts retirés dans les sources et aucun "
        "doublon proche détecté entre les partitions livrées. Le journal humain initial est vide.",
        "",
        "Sur le test historique déjà publié, le français concentrait 7 faux positifs et 6 faux négatifs. "
        "Une critique de fissure et une critique de poignée trop haute ont été signalées. Des insultes "
        "en arabe tunisien et en Arabizi ont été manquées. Le faible vocabulaire dialectal, le décalage "
        "forums/prestations, les extraits tronqués et les différences entre définitions de toxicité sont "
        "des causes plausibles. Les sorties du test historique sont citées ici pour l’analyse et ne sont "
        "chargées par aucun calcul de sélection v2.", "",
        "## Corpus v2 et indépendance", "",
        "| Partition | Origine | Langue | Source | Classe 0 | Classe 1 | Critiques factuelles annotées |",
        "| --- | --- | --- | --- | ---: | ---: | ---: |",
    ])
    for split, rows in zip(SPLITS, (train, validation, test), strict=True):
        distribution = Counter((r["origin"], r["language"], r["source"], r["label"]) for r in rows)
        critiques = Counter((r["origin"], r["language"], r["source"]) for r in rows if r["kind"] == "critique")
        for key in sorted({key[:3] for key in distribution}):
            lines.append(f"| {split} | {' | '.join(key)} | {distribution[(*key, '0')]} "
                         f"| {distribution[(*key, '1')]} | {critiques[key]} |")
    lines.extend([
        "",
        f"Train {len(train)}, validation {len(validation)}, nouveau test {len(test)}.",
        "Les commentaires publics et les exemples fictifs restent identifiés par la colonne origine. "
        "Les critiques factuelles annotées comprennent 90 scénarios de prestations fictifs et deux commentaires "
        "publics TUNIZI relus. Les autres exemples publics de classe 0 ne sont pas tous catégorisés par type.",
        "",
        "- Développement français enrichi avec les tweets annotés du français MLMA. Seuls les labels simples normal, "
        "offensive, abusive, hateful et disrespectful sont importés. [MLMA (MIT)](https://huggingface.co/datasets/nedjmaou/MLMA_hate_speech)",
        "- Test français public réservé à la partition officielle de test ToxiFrench. Le projet publie un protocole "
        "d’annotation en partie automatisé. Les labels n’ont pas tous été revérifiés pour HomeFix. "
        "[ToxiFrench (MIT)](https://huggingface.co/datasets/AxelDlv00/ToxiFrench)",
        "- MAGHREB-HOF, Messalti et Bessou, fournit les classes Clean, Hate et Insult. La profanité isolée est écartée. "
        "Tunisia provient de la prédiction de dialecte des auteurs et la graphie est estimée par les caractères. "
        "Les partitions ont été redéfinies par publication Facebook. [MAGHREB-HOF (CC BY 4.0)](https://zenodo.org/records/20597387)",
        "- Un extrait public TUNIZI a été relu par l’assistant avec la grille de toxicité HomeFix. "
        "La polarité d’origine a été ignorée et les cas ambigus ont été laissés de côté. Les labels restent "
        "provisoires en l’absence d’une seconde annotation indépendante. Cette source entière est réservée au test. "
        "[TUNIZI (MIT)](https://github.com/iCompass-ai/TUNIZI)",
        "",
        "Les textes historiques, y compris ceux du test, servent de liste d’exclusion pour tout nouvel exemple. "
        "Une détection lexicale des doublons normalisés, des variantes proches et de certaines translittérations "
        "est appliquée avant apprentissage. Les labels publics exacts contradictoires sont écartés. "
        "Les paraphrases sémantiques, auteurs et fils sans identifiant peuvent encore se recouper.", "",
    ])
    lines.extend(f"- {name} · {n}" for name, n in sorted(manifest["quality"].items()))
    lines.extend(["", "## Comparaison en quatre plis sur train et sélection sur validation", "",
                  "Les plis sont stratifiés par langue et classe et groupés par publication lorsqu’elle est connue. "
                  "Les scores CV mesurent le classificateur à sa décision native. La calibration sigmoïde est "
                  "ajustée exclusivement sur les prédictions hors pli de train.", "",
                  "| Modèle | TF-IDF | C | CV précision | CV rappel | CV F1 ± écart-type | CV accuracy | "
                  "Seuil val | F1 val | FPR val | FPR critiques val |",
                  "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"])
    for algo, rep, reg, _, cv, cut, val_result in candidates:
        lines.append(
            f"| {algo} | {rep} | {reg:g} | {cv['test_precision'].mean():.3f} | {cv['test_recall'].mean():.3f} "
            f"| {cv['test_f1'].mean():.3f} ± {cv['test_f1'].std():.3f} | {cv['test_accuracy'].mean():.3f} "
            f"| {cut:.2f} | {val_result.f1:.3f} | {val_result.fpr:.3f} | {val_result.critique_fpr:.3f} |"
        )
    lines.extend([
        "",
        f"Retenu · **{family}, {representation}, C={c:g}, seuil {threshold:.2f}**. "
        f"Validation · F1 toxique {outcome.f1:.3f}, précision {outcome.precision:.3f}, rappel {outcome.recall:.3f}, "
        f"{outcome.fp} faux positifs dont {outcome.critique_fp}/{outcome.critique_count} critiques factuelles.",
        "",
        "Le seuil maximise le F1 toxique parmi les points de la grille qui respectent un taux de faux positifs "
        f"de {FPR_LIMIT:.0%} au maximum et un taux de faux signalements des critiques de "
        f"{CRITIQUE_FPR_LIMIT:.0%} au maximum en validation. En cas d’égalité, priorité à la précision, "
        "puis au nombre de critiques et d’autres avis signalés à tort, puis au F1 de validation croisée.",
        "",
        "## Comparaison finale sur le même nouveau test", "",
        "Le modèle et le seuil sont figés avant la lecture du nouveau test par le script d’entraînement. "
        "La v1 conserve sa décision historique. Les matrices se lisent VN, FP, FN, VP. "
        "L’AP mesure le classement continu indépendamment du seuil.", "",
    ])
    old_result = metrics(test, past_pred)
    new_result = metrics(test, new_pred)
    lines.extend([
        f"Le F1 toxique passe de {old_result.f1:.3f} à {new_result.f1:.3f}. "
        f"Les faux négatifs passent de {old_result.fn} à {new_result.fn} et les faux positifs de "
        f"{old_result.fp} à {new_result.fp}. Les critiques factuelles signalées passent de "
        f"{old_result.critique_fp}/{old_result.critique_count} à "
        f"{new_result.critique_fp}/{new_result.critique_count}. "
        "Les contraintes choisies en validation ne garantissent pas une réduction des faux positifs sur un nouveau corpus.",
        "",
    ])
    scopes = [("Ensemble du test", list(range(len(test))))]
    for field, names in (("origin", ("public", "synthetic")), ("language", ("fr", "aeb-Arab", "aeb-Latn"))):
        for name in names:
            indices = [i for i, row in enumerate(test) if row[field] == name]
            if indices:
                scopes.append((name, indices))
    for name, indices in scopes:
        compare_rows(
            lines, name, [test[i] for i in indices], past_pred[indices], new_pred[indices],
            past_prob[indices], new_prob[indices],
        )
    lines.extend(["### Critiques négatives respectueuses", "",
                  "| Langue | Critiques | Faux positifs v1 | Faux positifs v2 |",
                  "| --- | ---: | ---: | ---: |"])
    for lang in ("fr", "aeb-Arab", "aeb-Latn"):
        indices = [i for i, row in enumerate(test) if row["kind"] == "critique" and row["language"] == lang]
        lines.append(f"| {lang} | {len(indices)} | {sum(past_pred[indices])} | {sum(new_pred[indices])} |")
    lines.extend([
        "", "### Matrice de confusion v2", "",
        "| Réel / Prédit | 0 | 1 |", "| --- | ---: | ---: |",
        f"| 0 | {new_result.tn} | {new_result.fp} |", f"| 1 | {new_result.fn} | {new_result.tp} |", "",
        "## Limites avant intégration", "",
        "- Le test est indépendant des exemples retenus pour ajuster le modèle, et plus large que les 36 avis historiques. "
        "Les quotas équilibrés par source publique et les corpus de discussion ne reproduisent ni la prévalence ni "
        "le vocabulaire de vrais avis HomeFix. Les scénarios fictifs élargissent la couverture des critiques.",
        "- L’apprentissage en Arabizi demeure synthétique. Le test public en Arabizi repose sur une seule relecture "
        "assistée et le dialecte du corpus arabe MAGHREB-HOF est estimé automatiquement. La généralisation "
        "à des utilisateurs réels reste à mesurer.",
        "- Relire les cas ambigus, réunir un corpus HomeFix anonymisé et autorisé annoté par deux locuteurs "
        "par graphie, puis confirmer le seuil sur une validation représentative. Préserver l’examen humain.",
        "",
    ])
    return "\n".join(lines)


def main():
    manifest = json.loads((V2 / "dataset_manifest.json").read_text(encoding="utf-8"))
    train = read_frozen("train", manifest)
    validation = read_frozen("val", manifest)
    validate_disjoint((train, validation))
    candidates, winner = select(train, validation)
    family, representation, c, pipeline, _, threshold, _ = winner
    decision = FixedThresholdClassifier(FrozenEstimator(pipeline), threshold=threshold, response_method="predict_proba")
    OUTPUT.mkdir(parents=True, exist_ok=True)
    joblib.dump(decision, OUTPUT / MODEL_FILENAME, compress=3)
    config = {"family": family, "features": representation, "C": c, "threshold": threshold,
              "validation_sha256": manifest["split_hashes"]["val"]}
    (OUTPUT / "decision.json").write_text(json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8")

    # No data from the new test is read before the model and threshold are saved.
    test = read_frozen("test", manifest)
    validate_disjoint((train, validation, test))
    previous = joblib.load(MODEL_DIR / MODEL_FILENAME)
    past_preds = previous.predict([row["text"] for row in test])
    past_probs = probability(previous, test)
    new_probs = probability(decision, test)
    new_preds = decision.predict([row["text"] for row in test])
    document = report(manifest, train, validation, test, candidates, winner, past_preds, new_preds, past_probs, new_probs)
    (OUTPUT / "improvement_report.md").write_text(document, encoding="utf-8")
    print(f"Rapport · {OUTPUT / 'improvement_report.md'}", flush=True)


if __name__ == "__main__":
    main()
