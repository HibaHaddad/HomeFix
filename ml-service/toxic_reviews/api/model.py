import json
import math
from dataclasses import dataclass
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from typing import Any

import joblib

from moderation import classify_score


class ModelUnavailable(Exception):
    """An operational failure with a message safe to expose over HTTP."""


@dataclass(frozen=True)
class ToxicityModel:
    pipeline: Any
    lower_threshold: float
    upper_threshold: float
    positive_index: int

    def score(self, text: str) -> float:
        # The saved estimator owns the V3 NLP preprocessing reused by V4.
        score = float(self.pipeline.predict_proba([text])[0][self.positive_index])
        if not math.isfinite(score) or not 0 <= score <= 1:
            raise ValueError("Probabilité de toxicité hors intervalle.")
        return score


def load_model(config_path: Path) -> ToxicityModel:
    try:
        config = json.loads(config_path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise ModelUnavailable("Fichier de configuration du modèle V4 introuvable.") from None
    except (OSError, ValueError):
        raise ModelUnavailable("Configuration du modèle V4 illisible.") from None

    try:
        lower, upper = config["lower_threshold"], config["upper_threshold"]
        if config["version"].lower() != "v4" or any(type(value) not in (int, float) for value in (lower, upper)):
            raise ValueError
        classify_score(0.0, lower, upper)
        filename, source, fingerprints = config["model_file"], config["source_model"], config["model_sha256"]
        if not isinstance(filename, str) or not filename.strip() or not isinstance(source, str) or not isinstance(fingerprints, dict):
            raise ValueError
        path = config_path.parent / filename
        expected_hash = fingerprints[source]
        if not isinstance(expected_hash, str) or len(expected_hash) != 64:
            raise ValueError
    except (AttributeError, KeyError, TypeError, ValueError):
        raise ModelUnavailable("Configuration du modèle V4 invalide.") from None

    try:
        contents = path.read_bytes()
    except FileNotFoundError:
        raise ModelUnavailable("Pipeline Joblib du modèle V4 introuvable.") from None
    except (OSError, ValueError):
        raise ModelUnavailable("Pipeline Joblib du modèle V4 illisible.") from None
    if sha256(contents).hexdigest() != expected_hash:
        raise ModelUnavailable("L’empreinte du pipeline diffère de la configuration V4.")

    try:
        pipeline = joblib.load(BytesIO(contents))
        classes = list(pipeline.classes_)
        if len(classes) != 2 or set(classes) != {0, 1}:
            raise ValueError
        model = ToxicityModel(pipeline, lower, upper, classes.index(1))
        model.score("Vérification du pipeline de modération.")
    except Exception:
        raise ModelUnavailable("Impossible de charger ou d’exécuter le pipeline V4 sauvegardé.") from None
    return model
