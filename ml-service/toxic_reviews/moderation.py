"""Decision boundaries shared by the V4 evaluator and the serving API."""

import math
from typing import Literal


Suspicion = Literal["faible", "intermediaire", "forte"]


def classify_score(score: float, low: float, high: float) -> Suspicion:
    if not math.isfinite(score) or not 0 <= score <= 1 or not 0 <= low < high <= 1:
        raise ValueError("Score ou seuils invalides.")
    if score >= high:
        return "forte"
    return "intermediaire" if score >= low else "faible"
