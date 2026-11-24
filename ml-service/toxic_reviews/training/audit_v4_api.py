"""Diagnose the frozen V4 model with a labelled multilingual manual suite."""

import argparse
import asyncio
import csv
import hashlib
import json
import math
import os
import secrets
import subprocess
import sys
from collections import Counter
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from dotenv import dotenv_values
from httpx2 import ASGITransport, AsyncClient

from api.main import create_app
from api.settings import DEFAULT_CONFIG, ROOT, Settings
from moderation import classify_score
from training.prepare_v3 import V3
from training.train_v3 import read_partition


CASES = ROOT / "tests" / "manual_v4_cases.csv"
OUTPUT = ROOT / "models" / "v4"
LEVEL_MAP = {"faible": "low", "intermediaire": "medium", "forte": "high"}
LANGUAGES = ("fr", "aeb-Arab", "aeb-Latn")
CATEGORIES = ("critique", "positif", "insulte")


def read_cases():
    with CASES.open(encoding="utf-8-sig", newline="") as stream:
        cases = list(csv.DictReader(stream, strict=True))
    counts = Counter((row["language"], row["category"]) for row in cases if row["category"] != "incident")
    if counts != Counter({(lang, category): 6 for lang in LANGUAGES for category in CATEGORIES}):
        raise ValueError("Le corpus de diagnostic doit couvrir les neuf groupes.")
    if any(row["expected_label"] != ("1" if row["category"] == "insulte" else "0") for row in cases):
        raise ValueError("Un label de diagnostic est incohérent avec sa catégorie.")
    return cases


def cli_prediction(text, model_path=None):
    command = [sys.executable, str(ROOT / "predict.py")]
    if model_path is not None:
        command.extend(("--model", str(model_path)))
    command.append(text)
    return json.loads(subprocess.check_output(command, cwd=ROOT, text=True, encoding="utf-8"))


def live_prediction(text):
    settings = dotenv_values(ROOT / ".env")
    key = os.getenv("TOXIC_REVIEWS_API_KEY") or settings.get("TOXIC_REVIEWS_API_KEY")
    if not key:
        return None, "Clé locale indisponible pour le contrôle du serveur déjà lancé."
    request = Request(
        "http://127.0.0.1:8000/predict", data=json.dumps({"text": text}).encode("utf-8"),
        headers={"Content-Type": "application/json", "X-API-Key": key},
    )
    try:
        with urlopen(request, timeout=4) as response:
            return json.load(response), "Serveur FastAPI local vérifié sur le port 8000."
    except HTTPError as error:
        return None, f"Le serveur local a renvoyé HTTP {error.code}."
    except (URLError, TimeoutError):
        return None, "Serveur local indisponible sur le port 8000."


async def exercise_api(cases):
    key = secrets.token_urlsafe()
    app = create_app(Settings(api_key=key, model_config=DEFAULT_CONFIG))
    async with app.router.lifespan_context(app):
        model = app.state.model
        if model is None:
            raise RuntimeError(app.state.model_error)
        results = []
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver") as client:
            for row in cases:
                response = await client.post("/predict", json={"text": row["text"]}, headers={"X-API-Key": key})
                response.raise_for_status()
                prediction = response.json()
                score = model.score(row["text"])
                level = LEVEL_MAP[classify_score(score, model.lower_threshold, model.upper_threshold)]
                if prediction["toxicity_score"] != score or prediction["level"] != level:
                    raise ValueError(f"Écart entre FastAPI et le pipeline pour {row['id']}")
                results.append(dict(row, **prediction))
    return model, results


def explain_margin(model, text):
    calibrated = model.pipeline.estimator.estimator
    pipeline = calibrated.calibrated_classifiers_[0].estimator
    preprocessing = pipeline.named_steps["preprocessing"]
    tfidf = pipeline.named_steps["tfidf"]
    classifier = pipeline.named_steps["classifier"]
    normalized = preprocessing.transform([text])[0]
    vector = tfidf.transform([normalized])[0]
    contributions = sorted(
        ((name, float(value * classifier.coef_[0, index]))
         for name, index, value in zip(tfidf.get_feature_names_out()[vector.indices], vector.indices, vector.data, strict=True)),
        key=lambda item: abs(item[1]), reverse=True,
    )
    margin = float(pipeline.decision_function([text])[0])
    intercept = float(classifier.intercept_[0])
    if not math.isclose(margin, intercept + sum(part for _, part in contributions), abs_tol=1e-9):
        raise ValueError("La décomposition de la marge du modèle ne concorde pas.")
    analyzer = tfidf.build_analyzer()
    absent = list(dict.fromkeys(gram for gram in analyzer(normalized) if gram not in tfidf.vocabulary_))
    training_manifest = json.loads((V3 / "manifest.json").read_text(encoding="utf-8"))
    french = [row for row in read_partition("train", training_manifest) if row["language"] == "fr"]
    occurrences = Counter(row["label"] for row in french if "je suis" in analyzer(row["clean_text"]))
    return normalized, contributions, absent, margin, intercept, tfidf.min_df, french, occurrences


def build_report(model, rows, incident, cli, legacy, live, live_note, model_hash):
    text = incident["text"]
    normalized, evidence, missing, margin, intercept, minimum, french, counts = explain_margin(model, text)
    classes = list(model.pipeline.classes_)
    probabilities = model.pipeline.predict_proba([text])[0]
    suite = [row for row in rows if row["category"] != "incident"]
    respectful = [row for row in suite if row["expected_label"] == "0"]
    toxic = [row for row in suite if row["expected_label"] == "1"]
    flagged = sum(row["is_flagged"] for row in respectful)
    held = sum(row["level"] == "high" for row in respectful)
    missed = sum(not row["is_flagged"] for row in toxic)
    lines = [
        "# Diagnostic V4 · critique légitime classée en forte suspicion", "",
        f"> {text}", "",
        "## Vérification du pipeline et comparaison avant/après", "",
        "FastAPI charge la politique V4, qui référence l’artefact V3 déjà entraîné. Le chargement vérifie son empreinte "
        "et récupère l’index de la classe toxique dans les classes du modèle. Les deux seuils et le pipeline ont été conservés.",
        "",
        f"- SHA-256 du pipeline · `{model_hash}`.",
        f"- Classes sérialisées · `{[int(value) for value in classes]}`. "
        f"Probabilité calibrée de 0 · **{probabilities[classes.index(0)]:.12f}**. "
        f"Probabilité calibrée de 1 · **{probabilities[classes.index(1)]:.12f}**.",
        f"- Le prétraitement sauvegardé {'laisse le texte intact' if normalized == text else 'normalise le texte avant le TF-IDF'}. "
        f"Texte transmis au TF-IDF · « {normalized} ».",
        "",
        "| Mesure | Score de la classe 1 | Sortie |",
        "| --- | ---: | --- |",
        "| Incident initial signalé | 0.827 | high · pending_moderation |",
        f"| Après vérification, FastAPI en test d’intégration | {incident['toxicity_score']:.12f} "
        f"| {incident['level']} · {incident['recommended_action']} |",
        f"| Après vérification, predict.py avec le même Joblib | {cli['score_toxicite']:.6f} "
        f"| label binaire {cli['label']} · {cli['classe']} |",
        f"| predict.py avec son artefact historique par défaut | {legacy['score_toxicite']:.6f} "
        f"| label binaire {legacy['label']} · {legacy['classe']} |",
    ]
    if live is not None:
        lines.append(f"| API locale déjà ouverte | {live['toxicity_score']:.12f} "
                     f"| {live['level']} · {live['recommended_action']} |")
    lines.extend([
        "", live_note, "",
        "La différence de décimales entre le CLI et l’API vient de l’arrondi à six décimales du CLI. "
        "La sortie CLI avec cet artefact applique la décision binaire de la V3. "
        "Le service V4 applique ses trois niveaux à la même probabilité de la classe 1.",
        "",
        "**Cause identifiée · erreur du classificateur.** Le faux positif se reproduit à l’identique dans le pipeline, "
        "le CLI avec le bon artefact et FastAPI. Aucune inversion de classes, erreur de prétraitement ou "
        "différence de chargement n’a été observée. Les corrections apportées concernent le diagnostic et la "
        "documentation. Les prédictions du modèle n’ont pas changé.",
        "",
        "## Analyse du SVM sur ce commentaire", "",
        f"Le TF-IDF de mots utilise un minimum de {minimum} documents par n-gramme. "
        f"Les n-grammes suivants sont absents du vocabulaire appris · {', '.join(f'`{gram}`' for gram in missing)}.",
        "",
        f"La marge avant calibration est **{margin:.4f}** et le biais du SVM **{intercept:.4f}**. "
        "Les contributions ci-dessous sont mesurées avant la calibration sigmoïde : elles s’additionnent à la marge.",
        "",
        "| N-gramme retenu | Contribution à la marge toxique |",
        "| --- | ---: |",
        *(f"| `{gram}` | {part:+.4f} |" for gram, part in evidence),
        "",
        f"Dans les {len(french)} commentaires français d’entraînement V3, le bigramme `je suis` apparaît "
        f"dans **{counts['1']}** textes étiquetés toxiques et **{counts['0']}** textes étiquetés respectueux. "
        f"Le lot contient {sum(row['kind'] == 'critique' for row in french)} critiques françaises identifiées. "
        "Cette asymétrie et le petit vocabulaire métier expliquent pourquoi un tour banal pèse sur le score. "
        "La vérification n’établit pas que les labels de ces exemples sont erronés. "
        "[Calibration scikit-learn](https://scikit-learn.org/stable/modules/calibration.html)",
        "",
        "| Variante diagnostique | Score V4 |",
        "| --- | ---: |",
    ])
    for variant in (
        "Le plombier est arrivé en retard.", "Je suis déçu.",
        "Le plombier est arrivé à l’heure, je suis satisfait.",
    ):
        lines.append(f"| {variant} | {model.score(variant):.6f} |")
    lines.extend([
        "", "Ces variantes vérifient la sensibilité du modèle. Elles ne servent ni à l’ajustement ni à une règle de décision.",
        "",
        "## Cas manuels annotés", "",
        f"Le corpus compte **{len(suite)}** scénarios fictifs hors incident. "
        f"Parmi les **{len(respectful)}** avis respectueux, **{flagged}** sont signalés à tort, "
        f"dont **{held}** seraient mis en attente. Parmi les **{len(toxic)}** insultes, "
        f"**{missed}** sont classées en suspicion faible.",
        "",
        "| Langue | Catégorie | Effectif | Low | Medium | High |",
        "| --- | --- | ---: | ---: | ---: | ---: |",
    ])
    for language in LANGUAGES:
        for category in CATEGORIES:
            group = Counter(row["level"] for row in suite if row["language"] == language and row["category"] == category)
            lines.append(f"| {language} | {category} | {sum(group.values())} | {group['low']} "
                         f"| {group['medium']} | {group['high']} |")
    lines.extend([
        "", "Le [CSV détaillé](./diagnostic-manuel-V4.csv) contient chaque phrase, le label proposé et la réponse réelle. "
        "Le lot est un diagnostic ciblé, pas une estimation de la précision en production.",
        "",
        "## Enrichissement ciblé et prochaine évaluation", "",
        "1. Constituer un lot de critiques factuelles et sévères par langue sur les retards, le prix, les réparations "
        "non résolues et la communication. Inclure des avis positifs et des insultes présentant les mêmes syntagmes "
        "courants, comme « je suis », et les mêmes thèmes. Répartir les scénarios apparentés dans un même groupe "
        "pour que des formulations jumelles ne traversent pas les partitions.",
        "2. Ajouter des avis métier anonymisés sur une base autorisée, avec une double annotation par des locuteurs "
        "de chaque graphie et arbitrage des désaccords. Étiqueter explicitement les critiques et conserver la provenance "
        "réelle ou fictive. Garder ce diagnostic comme référence de régression séparée de Train.",
        "3. Comparer V4 au candidat sur un nouveau test scellé, groupé par auteur ou intervention lorsque les "
        "identifiants sont disponibles et contrôlé pour les variantes proches. Choisir le modèle et ses seuils sur "
        "Validation. Fixer à l’avance un objectif de baisse des mises en attente injustifiées des critiques, "
        "un plancher de rappel des insultes et un budget d’alertes. Publier les effectifs, les écarts et "
        "l’incertitude par langue et par niveau de suspicion avant tout remplacement.",
        "",
        "Aucun candidat n’a été réentraîné, et aucun résultat après enrichissement n’est disponible.",
        "",
    ])
    return "\n".join(lines)


def main():
    parser = argparse.ArgumentParser(description="Reproduire et documenter le faux positif V4.")
    parser.add_argument("--verify-local-server", action="store_true", help="Comparer aussi au serveur local sur le port 8000.")
    args = parser.parse_args()
    model, rows = asyncio.run(exercise_api(read_cases()))
    incident, = [row for row in rows if row["category"] == "incident"]
    config = json.loads(DEFAULT_CONFIG.read_text(encoding="utf-8"))
    path = (DEFAULT_CONFIG.parent / config["model_file"]).resolve()
    cli = cli_prediction(incident["text"], path)
    legacy = cli_prediction(incident["text"])
    if cli["score_toxicite"] != round(incident["toxicity_score"], 6):
        raise ValueError("La probabilité du CLI diffère de celle de FastAPI.")
    live, live_note = (
        live_prediction(incident["text"]) if args.verify_local_server
        else (None, "Contrôle HTTP sur le serveur local non demandé.")
    )
    if live and live != {name: incident[name] for name in live}:
        raise ValueError("Le serveur local ne répond pas comme l’API alimentée par la configuration V4 figée.")
    report = build_report(model, rows, incident, cli, legacy, live, live_note, hashlib.sha256(path.read_bytes()).hexdigest())
    OUTPUT.mkdir(parents=True, exist_ok=True)
    with (OUTPUT / "diagnostic-manuel-V4.csv").open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=tuple(rows[0]))
        writer.writeheader()
        writer.writerows(rows)
    destination = OUTPUT / "diagnostic-faux-positif-V4.md"
    destination.write_text(report, encoding="utf-8", newline="\n")
    print(destination)


if __name__ == "__main__":
    main()
