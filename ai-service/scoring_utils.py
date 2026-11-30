
"""
HomeFix - Recommendation System V3
Stage 12.5.1 - Score normalization

Independent numerical utilities for hybrid ranking.

No model training.
No dataset modification.
No file access.
"""

from numbers import Real

import numpy as np


# ==========================================================
# DEFAULT PARAMETERS
# ==========================================================

DEFAULT_GEO_TAU_KM = 10.0

DEFAULT_ML_WEIGHT = 0.60

DEFAULT_GEO_WEIGHT = 0.30

DEFAULT_QUALITY_WEIGHT = 0.10

NEUTRAL_ML_SCORE = 0.50

MAX_RATING = 5.0

NUMERICAL_TOLERANCE = 1e-12


# ==========================================================
# 1. NUMERICAL VALIDATION
# ==========================================================

def validate_numeric_vector(values, name="values"):
    """
    Convert a one-dimensional numerical vector to float64.

    Empty vectors are allowed.

    Reject:
        - scalar inputs
        - multidimensional arrays
        - strings
        - boolean values
        - NaN
        - infinity

    Return an independent NumPy array.
    """

    try:

        array = np.asarray(values)

    except (TypeError, ValueError) as error:

        raise ValueError(
            f"{name}: tableau numerique invalide"
        ) from error

    if array.ndim != 1:

        raise ValueError(
            f"{name}: un tableau 1D est obligatoire"
        )

    # Inspect original values to reject mixed booleans
    # and numerical strings before float conversion.

    original = np.asarray(values, dtype=object)

    for value in original:

        if (
            isinstance(value, (bool, np.bool_))
            or not isinstance(value, Real)
        ):

            raise ValueError(
                f"{name}: valeurs numeriques obligatoires"
            )

    try:

        array = array.astype(
            np.float64,
            copy=True
        )

    except (TypeError, ValueError, OverflowError) as error:

        raise ValueError(
            f"{name}: conversion numerique impossible"
        ) from error

    if not np.isfinite(array).all():

        raise ValueError(
            f"{name}: NaN ou infini interdit"
        )

    return array


def validate_numeric_scalar(value, name):
    """
    Validate a finite numerical scalar.
    """

    if (
        isinstance(value, (bool, np.bool_))
        or not isinstance(value, Real)
    ):

        raise ValueError(
            f"{name}: valeur numerique obligatoire"
        )

    try:

        value = float(value)

    except (TypeError, ValueError, OverflowError) as error:

        raise ValueError(
            f"{name}: valeur numerique invalide"
        ) from error

    if not np.isfinite(value):

        raise ValueError(
            f"{name}: valeur non finie"
        )

    return value


def validate_unit_scores(values, name):
    """
    Validate scores belonging to [0, 1].
    """

    scores = validate_numeric_vector(
        values,
        name
    )

    if np.any(scores < 0.0):

        raise ValueError(
            f"{name}: score inferieur a 0"
        )

    if np.any(scores > 1.0):

        raise ValueError(
            f"{name}: score superieur a 1"
        )

    return scores


# ==========================================================
# 2. LIGHTFM SCORE NORMALIZATION
# ==========================================================

def normalize_ml_scores(raw_scores):
    """
    Min-Max normalization of raw LightFM scores.

    Normalization must be applied to all eligible
    candidates before Top-K selection.

    Formula:
        (score - min_score) / (max_score - min_score)

    Constant or single-element vectors receive 0.5.
    """

    scores = validate_numeric_vector(
        raw_scores,
        "raw_scores"
    )

    if scores.size == 0:

        return scores

    min_score = float(np.min(scores))

    max_score = float(np.max(scores))

    if min_score == max_score:

        return np.full(
            scores.shape,
            NEUTRAL_ML_SCORE,
            dtype=np.float64
        )

    # Scaling before subtraction avoids overflow
    # when very large finite scores have opposite signs.

    scale = max(
        abs(min_score),
        abs(max_score)
    )

    scaled_scores = scores / scale

    scaled_min = float(
        np.min(scaled_scores)
    )

    scaled_max = float(
        np.max(scaled_scores)
    )

    score_range = scaled_max - scaled_min

    if score_range <= NUMERICAL_TOLERANCE:

        return np.full(
            scores.shape,
            NEUTRAL_ML_SCORE,
            dtype=np.float64
        )

    normalized = (
        scaled_scores - scaled_min
    ) / score_range

    return np.clip(
        normalized,
        0.0,
        1.0
    )


# ==========================================================
# 3. GEOGRAPHICAL SCORE
# ==========================================================

def compute_geo_scores(
    distances_km,
    tau_km=DEFAULT_GEO_TAU_KM
):
    """
    Exponential geographical score.

    Formula:
        exp(-distance / tau)

    Distances must be non-negative.
    Tau must be strictly positive.

    This function does not determine eligibility.
    Geographic filtering must happen before scoring.
    """

    tau_km = validate_numeric_scalar(
        tau_km,
        "tau_km"
    )

    if tau_km <= 0.0:

        raise ValueError(
            "tau_km doit etre strictement positif"
        )

    distances = validate_numeric_vector(
        distances_km,
        "distances_km"
    )

    if np.any(distances < 0.0):

        raise ValueError(
            "Une distance ne peut pas etre negative"
        )

    # Extremely large distance/tau ratios can become
    # infinity. Their exponential score is safely zero.

    with np.errstate(
        over="ignore",
        under="ignore"
    ):

        scores = np.exp(
            -distances / tau_km
        )

    return np.clip(
        scores,
        0.0,
        1.0
    )


# ==========================================================
# 4. QUALITY SCORE
# ==========================================================

def compute_quality_scores(ratings):
    """
    Normalize ratings from [0, 5] to [0, 1].

    Formula:
        rating / 5

    Missing ratings are rejected.

    Cold-start and missing-rating policies
    will be implemented separately.
    """

    ratings = validate_numeric_vector(
        ratings,
        "ratings"
    )

    if np.any(ratings < 0.0):

        raise ValueError(
            "Une note ne peut pas etre negative"
        )

    if np.any(ratings > MAX_RATING):

        raise ValueError(
            "Une note ne peut pas depasser 5"
        )

    return ratings / MAX_RATING


# ==========================================================
# 5. HYBRID WEIGHT VALIDATION
# ==========================================================

def validate_weights(
    ml_weight,
    geo_weight,
    quality_weight
):
    """
    Validate three non-negative weights.

    Their sum must be equal to 1,
    within numerical tolerance.
    """

    weights = validate_numeric_vector(

        [
            ml_weight,
            geo_weight,
            quality_weight
        ],

        "hybrid_weights"
    )

    if np.any(weights < 0.0):

        raise ValueError(
            "Les poids doivent etre positifs ou nuls"
        )

    if np.any(weights > 1.0):

        raise ValueError(
            "Chaque poids doit etre inferieur ou egal a 1"
        )

    total = float(weights.sum())

    if not np.isclose(
        total,
        1.0,
        rtol=0.0,
        atol=NUMERICAL_TOLERANCE
    ):

        raise ValueError(
            "La somme des poids doit etre egale a 1"
        )

    return weights


# ==========================================================
# 6. HYBRID SCORE COMBINATION
# ==========================================================

def combine_scores(
    ml_scores,
    geo_scores,
    quality_scores,
    ml_weight=DEFAULT_ML_WEIGHT,
    geo_weight=DEFAULT_GEO_WEIGHT,
    quality_weight=DEFAULT_QUALITY_WEIGHT
):
    """
    Combine three normalized score vectors.

    Formula:
        alpha * ML
        + beta * Geo
        + gamma * Quality

    All vectors must:
        - contain finite values
        - belong to [0, 1]
        - have the same length
        - follow the same candidate order

    This function does not sort candidates.
    """

    weights = validate_weights(
        ml_weight,
        geo_weight,
        quality_weight
    )

    ml = validate_unit_scores(
        ml_scores,
        "ml_scores"
    )

    geo = validate_unit_scores(
        geo_scores,
        "geo_scores"
    )

    quality = validate_unit_scores(
        quality_scores,
        "quality_scores"
    )

    if not (
        len(ml) == len(geo) == len(quality)
    ):

        raise ValueError(
            "Les trois tableaux doivent avoir "
            "la meme longueur"
        )

    hybrid_scores = (

        weights[0] * ml

        + weights[1] * geo

        + weights[2] * quality
    )

    return np.clip(
        hybrid_scores,
        0.0,
        1.0
    )


# ==========================================================
# 7. DEMONSTRATION
# ==========================================================

def main():

    print(
        "========== HOMEFIX V3 SCORING =========="
    )

    professional_ids = [

        "P001",
        "P002",
        "P003",
        "P004",
        "P005"
    ]

    raw_ml_scores = np.array([

        1.8,
        0.9,
        1.2,
        -0.4,
        0.5
    ])

    distances_km = np.array([

        12.0,
        2.0,
        5.0,
        1.0,
        8.0
    ])

    ratings = np.array([

        4.5,
        4.8,
        4.9,
        4.2,
        5.0
    ])

    ml_scores = normalize_ml_scores(
        raw_ml_scores
    )

    geo_scores = compute_geo_scores(
        distances_km
    )

    quality_scores = compute_quality_scores(
        ratings
    )

    hybrid_scores = combine_scores(

        ml_scores,

        geo_scores,

        quality_scores
    )

    print("\nParametres de demonstration :")

    print(
        "Tau geographique :",
        DEFAULT_GEO_TAU_KM,
        "km"
    )

    print("Poids ML :", DEFAULT_ML_WEIGHT)

    print("Poids Geo :", DEFAULT_GEO_WEIGHT)

    print(
        "Poids Qualite :",
        DEFAULT_QUALITY_WEIGHT
    )

    print("\n========== SCORES ==========")

    print(

        f"{'ID':<8}"

        f"{'ML brut':>10}"

        f"{'Dist km':>10}"

        f"{'Note':>8}"

        f"{'ML norm':>10}"

        f"{'Geo':>10}"

        f"{'Qualite':>10}"

        f"{'Hybride':>10}"
    )

    for index, professional_id in enumerate(
        professional_ids
    ):

        print(

            f"{professional_id:<8}"

            f"{raw_ml_scores[index]:>10.4f}"

            f"{distances_km[index]:>10.2f}"

            f"{ratings[index]:>8.2f}"

            f"{ml_scores[index]:>10.4f}"

            f"{geo_scores[index]:>10.4f}"

            f"{quality_scores[index]:>10.4f}"

            f"{hybrid_scores[index]:>10.4f}"
        )

    print("\n========== CLASSEMENT ==========")

    # Deterministic ordering:
    # 1. Highest hybrid score
    # 2. Shortest distance
    # 3. Professional ID

    ranking = sorted(

        range(len(professional_ids)),

        key=lambda index: (

            -hybrid_scores[index],

            distances_km[index],

            professional_ids[index]
        )
    )

    for rank, index in enumerate(
        ranking,
        start=1
    ):

        print(

            f"{rank}. "

            f"{professional_ids[index]}"

            f" | Score : {hybrid_scores[index]:.6f}"

            f" | Distance : {distances_km[index]:.2f} km"
        )

    print(
        "\nDemonstration des scores reussie !"
    )


if __name__ == "__main__":

    main()

