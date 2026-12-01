
import json
import unittest
import time

from pathlib import Path
from datetime import datetime, timezone

from recommendation_config import (
    DEFAULT_SEARCH_RADIUS_KM,
    MIN_SEARCH_RADIUS_KM,
    MAX_SEARCH_RADIUS_KM,
    DEFAULT_TOP_K,
    MAX_TOP_K
)


BASE = Path(__file__).resolve().parent

OUT = BASE / "evaluation" / "v3"


def main():

    # ======================================
    # 1. CHARGEMENT DES TESTS
    # ======================================

    modules = [
        "test_geo_utils",
        "test_geo_filter",
        "test_candidate_service"
    ]

    loader = unittest.TestLoader()

    suite = loader.loadTestsFromNames(modules)

    # ======================================
    # 2. EXECUTION DES TESTS
    # ======================================

    print("========== TESTS AUTOMATISES ==========")

    start = time.perf_counter()

    runner = unittest.TextTestRunner(
        verbosity=2
    )

    result = runner.run(suite)

    duration = time.perf_counter() - start

    # ======================================
    # 3. VERIFICATION DES RESULTATS
    # ======================================

    validated = (
        result.wasSuccessful()
        and result.testsRun >= 44
        and len(result.skipped) == 0
        and len(result.expectedFailures) == 0
    )

    # ======================================
    # 4. RAPPORT DE VALIDATION
    # ======================================

    report = {

        "version": "V3",

        "stage": "11.3",

        "status": (
            "validated"
            if validated
            else "failed"
        ),

        "generated_at": datetime.now(
            timezone.utc
        ).isoformat(),

        "synthetic_data": True,

        "test_modules": modules,

        "tests": {

            "executed": result.testsRun,

            "passed": (
                result.testsRun
                - len(result.failures)
                - len(result.errors)
                - len(result.skipped)
                - len(result.expectedFailures)
                - len(result.unexpectedSuccesses)
            ),

            "failures": len(result.failures),

            "errors": len(result.errors),

            "skipped": len(result.skipped),

            "expected_failures":
                len(result.expectedFailures),

            "unexpected_successes":
                len(result.unexpectedSuccesses),

            "duration_seconds":
                round(duration, 6)
        },

        "configuration": {

            "default_search_radius_km":
                DEFAULT_SEARCH_RADIUS_KM,

            "min_search_radius_km":
                MIN_SEARCH_RADIUS_KM,

            "max_search_radius_km":
                MAX_SEARCH_RADIUS_KM,

            "default_top_k":
                DEFAULT_TOP_K,

            "max_top_k":
                MAX_TOP_K
        },

        "implemented_rules": [

            "client_id_required",

            "unknown_ml_client_allowed",

            "valid_service_category_required",

            "valid_coordinates_required",

            "approved_professionals_only",

            "matching_category_only",

            "registration_date_respected",

            "client_search_radius_respected",

            "professional_service_radius_respected",

            "no_automatic_radius_expansion",

            "all_eligible_candidates_preserved",

            "empty_results_supported",

            "insufficient_candidates_supported"
        ],

        "pending_rules": [

            "real_user_authentication",

            "account_suspension",

            "real_professional_availability",

            "budget_constraints"
        ],

        "model_trained": False,

        "ready_for_ml_preparation": validated
    }

    # ======================================
    # 5. SAUVEGARDE DU RAPPORT
    # ======================================

    OUT.mkdir(
        parents=True,
        exist_ok=True
    )

    output_file = (
        OUT / "business_rules_validation.json"
    )

    output_file.write_text(
        json.dumps(report, indent=2),
        encoding="utf-8"
    )

    print("\n========== RAPPORT FINAL ==========")

    print(json.dumps(report, indent=2))

    print("\nRapport sauvegarde :", output_file)

    if not validated:

        raise SystemExit(
            "Validation des regles metier echouee."
        )

    print("\nEtape 11 validee !")


if __name__ == "__main__":
    main()

