"""Predict the toxicity class and optional calibrated score of one comment."""

import argparse
import json
from pathlib import Path

import joblib

from preprocessing import preprocess_text


DEFAULT_MODEL = Path(__file__).resolve().parent / "models" / "toxicity_pipeline.joblib"
CLASSES = {0: "respectueux", 1: "toxique"}


def main() -> None:
    parser = argparse.ArgumentParser(description="Tester la toxicité d’un ou plusieurs commentaires.")
    parser.add_argument("texts", nargs="+", help="Chaque commentaire entre guillemets.")
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL, help="Pipeline Joblib local.")
    args = parser.parse_args()
    for index, text in enumerate(args.texts, start=1):
        if not preprocess_text(text):
            parser.error(f"Le commentaire {index} ne contient aucun texte après nettoyage.")
    if not args.model.is_file():
        parser.exit(1, f"Pipeline introuvable · {args.model}. Exécuter l’entraînement de l’étape 4.\n")

    pipeline = joblib.load(args.model)
    predictions = pipeline.predict(args.texts)
    results = [{"label": int(label), "classe": CLASSES[int(label)]} for label in predictions]
    if hasattr(pipeline, "predict_proba"):
        toxic_column = list(pipeline.classes_).index(1)
        probabilities = pipeline.predict_proba(args.texts)[:, toxic_column]
        for result, probability in zip(results, probabilities, strict=True):
            result["score_toxicite"] = round(float(probability), 6)
    if len(results) == 1:
        print(json.dumps(results[0]))
    else:
        batch = [dict(text=text, **result) for text, result in zip(args.texts, results, strict=True)]
        print(json.dumps(batch, indent=2))


if __name__ == "__main__":
    main()
