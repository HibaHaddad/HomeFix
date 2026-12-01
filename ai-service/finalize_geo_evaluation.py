
import json
from pathlib import Path

import pandas as pd

from recommendation_config import (
    DEFAULT_SEARCH_RADIUS_KM,
    MIN_SEARCH_RADIUS_KM,
    MAX_SEARCH_RADIUS_KM,
    DEFAULT_TOP_K,
    SUPPORTED_SEARCH_RADII_KM
)


BASE = Path(__file__).resolve().parent

OUT = BASE / "evaluation" / "v3"


def main():

    # ======================================
    # 1. CHARGEMENT DES RAPPORTS
    # ======================================

    report = json.loads(
        (OUT / "geo_evaluation_report.json")
        .read_text(encoding="utf-8")
    )

    summary = pd.read_csv(
        OUT / "geo_summary_by_radius.csv"
    )

    # ======================================
    # 2. VALIDATION
    # ======================================

    if report["total_scenarios"] != 320:
        raise ValueError(
            "Nombre de scenarios incorrect"
        )

    if report["total_geo_violations"] != 0:
        raise ValueError(
            "Violations geographiques detectees"
        )

    if report["empty_searches"] != 0:
        raise ValueError(
            "Recherches sans resultat detectees"
        )

    if set(summary["radius_km"]) != set(
        SUPPORTED_SEARCH_RADII_KM
    ):
        raise ValueError(
            "Rayons testes incorrects"
        )

    selected = summary[
        summary["radius_km"]
        == DEFAULT_SEARCH_RADIUS_KM
    ]

    if len(selected) != 1:
        raise ValueError(
            "Rayon par defaut introuvable"
        )

    row = selected.iloc[0]

    # ======================================
    # 3. RAPPORT FINAL
    # ======================================

    final_report = {

        "version": "V3",

        "stage": "10.4",

        "status": "validated",

        "synthetic_data": True,

        "evaluation_scenarios":
            report["total_scenarios"],

        "geo_violations":
            report["total_geo_violations"],

        "configuration": {

            "default_search_radius_km":
                DEFAULT_SEARCH_RADIUS_KM,

            "min_search_radius_km":
                MIN_SEARCH_RADIUS_KM,

            "max_search_radius_km":
                MAX_SEARCH_RADIUS_KM,

            "default_top_k":
                DEFAULT_TOP_K,

            "distance_method":
                "Haversine",

            "automatic_radius_expansion":
                False
        },

        "default_radius_metrics": {

            "mean_candidates":
                float(row["mean_candidates"]),

            "coverage_pct":
                float(row["coverage_pct"]),

            "top5_coverage_pct":
                float(row["top5_coverage_pct"]),

            "mean_top5_distance_km":
                float(row["mean_top5_distance_km"]),

            "geo_violations":
                int(row["geo_violations"])
        },

        "hard_constraints": [
            "approved_professional",
            "matching_category",
            "valid_coordinates",
            "registered_before_or_on_search_date",
            "within_client_search_radius",
            "within_professional_service_radius"
        ],

        "insufficient_candidates_policy":
            "return_available_candidates",

        "empty_results_policy":
            "suggest_radius_expansion",

        "model_trained": False,

        "limitations": [
            "Synthetic dataset",
            "City center evaluation only",
            "Straight-line distances",
            "Unequal geographical candidate density",
            "Default radius not optimized on real data"
        ]
    }

    # ======================================
    # 4. SAUVEGARDE
    # ======================================

    output_file = (
        OUT / "geo_final_validation.json"
    )

    output_file.write_text(
        json.dumps(final_report, indent=2),
        encoding="utf-8"
    )

    print("========== VALIDATION FINALE ==========")

    print(json.dumps(final_report, indent=2))

    print("\nRapport sauvegarde :", output_file)

    print("\nEtape 10 validee !")


if __name__ == "__main__":
    main()

