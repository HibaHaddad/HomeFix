
import hashlib
import json
import unittest

from datetime import datetime, timezone
from pathlib import Path
from time import perf_counter

import numpy as np
import pandas as pd

from hybrid_ranker import HybridRanker
from geo_utils import haversine

BASE = Path(__file__).resolve().parent
EVAL = BASE / "evaluation/v3"
OUT = EVAL / "stage12_final"

TOP_K = 5


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_json(path):
    return json.loads(path.read_text())


def main():

    if OUT.exists():
        raise FileExistsError(OUT)

    # 1. Full regression tests.

    modules = [
        "test_geo_utils",
        "test_geo_filter",
        "test_candidate_service",
        "test_scoring_utils",
        "test_hybrid_ranker"
    ]

    suite = unittest.defaultTestLoader.loadTestsFromNames(
        modules
    )

    result = unittest.TextTestRunner(
        verbosity=1
    ).run(suite)

    assert result.wasSuccessful()
    assert result.testsRun >= 148
    assert not result.skipped
    assert not result.expectedFailures
    assert not result.unexpectedSuccesses

    # 2. Verify validation data integrity.

    analysis = read_json(
        EVAL / "scoring_analysis/scoring_analysis_report.json"
    )

    for relative_path, expected in analysis[
        "source_sha256"
    ].items():

        assert sha256(BASE / relative_path) == expected

    validation_file = EVAL / "validation_interactions.csv"

    validation = pd.read_csv(validation_file)

    assert len(validation) == 1859
    assert validation["interaction_id"].is_unique
    assert validation["weight"].gt(0).all()

    dates = pd.to_datetime(
        validation["interaction_date"]
    )

    assert dates.min() >= pd.Timestamp("2026-10-01")
    assert dates.max() <= pd.Timestamp("2026-10-31")

    tuning = read_json(
        EVAL / "hybrid_tuning/hybrid_tuning_report.json"
    )

    assert tuning["test_evaluated"] is False

    for filename, expected in tuning[
        "source_sha256"
    ].items():

        assert sha256(
            EVAL / "scoring_analysis" / filename
        ) == expected

    config_file = (
        EVAL / "hybrid_tuning/hybrid_config.json"
    )

    config = read_json(config_file)

    selected = tuning["best_genuine_hybrid"]

    for key in [
        "experiment_id",
        "ml_weight",
        "geo_weight",
        "quality_weight",
        "geo_tau_km"
    ]:
        assert config[key] == selected[key]

    assert config["selection_split"] == "validation"
    assert config["test_evaluated"] is False

    # 3. Evaluate the actual recommendation engine.

    ranker = HybridRanker()

    catalog = pd.read_csv(
        BASE / "data/v3/professionals_v3.csv"
    ).set_index("professional_id")

    rows = []

    for i, event in enumerate(
        validation.itertuples(index=False),
        start=1
    ):

        start = perf_counter()

        response = ranker.recommend(
            client_id=event.client_id,
            category_id=event.category_id,
            latitude=float(event.service_latitude),
            longitude=float(event.service_longitude),
            search_radius_km=15.0,
            limit=TOP_K,
            as_of=str(event.interaction_date)
        )

        latency = (perf_counter() - start) * 1000

        recommendations = response["recommendations"]
        metadata = response["metadata"]

        assert len(recommendations) <= TOP_K
        assert not metadata["radius_expanded"]

        ids = [
            row["professional_id"]
            for row in recommendations
        ]

        assert len(ids) == len(set(ids))

        scores = [
            row["hybrid_score"]
            for row in recommendations
        ]

        assert scores == sorted(scores, reverse=True)

        # Independently verify each returned professional.

        for row in recommendations:

            professional = catalog.loc[
                row["professional_id"]
            ]

            assert str(
                professional["approved"]
            ).lower() == "true"

            assert professional["category_id"] == (
                event.category_id
            )

            assert pd.Timestamp(
                professional["registered_date"]
            ) <= pd.Timestamp(event.interaction_date)

            distance = haversine(
                float(event.service_latitude),
                float(event.service_longitude),
                float(professional["latitude"]),
                float(professional["longitude"])
            )

            assert np.isclose(
                distance,
                row["distance_km"],
                atol=1e-6,
                rtol=0
            )

            assert distance <= 15.0 + 1e-9

            assert distance <= (
                professional["service_radius_km"] + 1e-9
            )

            assert 0 <= row["hybrid_score"] <= 1

        rank = (
            ids.index(event.professional_id) + 1
            if event.professional_id in ids
            else None
        )

        hit = int(rank is not None)

        rows.append({
            "interaction_id": event.interaction_id,
            "client_id": event.client_id,
            "candidate_count": metadata["candidate_count"],
            "returned_count": len(ids),
            "hit_at_5": hit,
            "precision_at_5": hit / TOP_K,
            "recall_at_5": float(hit),
            "ndcg_at_5": (
                1.0 / np.log2(rank + 1)
                if rank else 0.0
            ),
            "mrr_at_5": (
                1.0 / rank if rank else 0.0
            ),
            "mean_top5_distance_km": (
                float(np.mean([
                    row["distance_km"]
                    for row in recommendations
                ]))
                if recommendations else None
            ),
            "latency_ms": latency
        })

        if i % 250 == 0 or i == len(validation):
            print(f"Validation: {i}/{len(validation)}")

    details = pd.DataFrame(rows)

    metrics = {
        column: float(details[column].mean())
        for column in [
            "precision_at_5",
            "recall_at_5",
            "ndcg_at_5",
            "mrr_at_5",
            "mean_top5_distance_km"
        ]
    }

    # 4. Reproduce the selected tuning results.

    for key, actual in metrics.items():

        assert np.isclose(
            actual,
            selected[key],
            atol=1e-9,
            rtol=0
        ), f"Ranking reproduction mismatch: {key}"

    print("Selected hybrid reproduction: OK")

    assert details["candidate_count"].sum() == 9351

    # 5. Generate the final stage report.

    report = {
        "version": "V3",
        "stage": "12",
        "status": "validated",
        "validated_at_utc": datetime.now(
            timezone.utc
        ).isoformat(),
        "synthetic_data": True,
        "validation_events": len(details),
        "tests": {
            "executed": result.testsRun,
            "failures": len(result.failures),
            "errors": len(result.errors),
            "skipped": len(result.skipped)
        },
        "selected_lightfm_experiment": "EXP020",
        "selected_hybrid_config": config,
        "validation_metrics": metrics,
        "reference_metrics": tuning["references"],
        "best_overall_configuration": tuning["best_overall"],
        "hybrid_beats_nearest": tuning[
            "hybrid_beats_nearest"
        ],
        "candidate_coverage_pct": float(
            100 * details["candidate_count"].gt(0).mean()
        ),
        "geographical_violations": 0,
        "latency_ms": {
            "mean": float(details["latency_ms"].mean()),
            "median": float(details["latency_ms"].median()),
            "p95": float(
                details["latency_ms"].quantile(0.95)
            )
        },
        "selected_results_reproduced": True,
        "automatic_radius_expansion": False,
        "model_retrained": False,
        "test_evaluated": False,
        "cold_start_policy": "provisional",
        "ready_for_stage13": True,
        "limitations": [
            "Synthetic data only",
            "Validation used for model and weight selection",
            "No independent final test yet",
            "Cold-start policy not fully evaluated",
            "No real database or API integration",
            "Straight-line distance"
        ]
    }

    OUT.mkdir(parents=True, exist_ok=False)

    details.to_csv(
        OUT / "hybrid_validation_details.csv",
        index=False
    )

    with (OUT / "locked_hybrid_config.json").open("x") as file:
        json.dump(config, file, indent=4, allow_nan=False)

    report["artifact_sha256"] = {
        name: sha256(OUT / name)
        for name in [
            "hybrid_validation_details.csv",
            "locked_hybrid_config.json"
        ]
    }

    with (OUT / "stage12_report.json").open("x") as file:
        json.dump(
            report, file, indent=4, allow_nan=False
        )

    print("\n========== STAGE 12 REPORT ==========")

    print(json.dumps(report, indent=4))

    print("\nStage 12 validated successfully.")


if __name__ == "__main__":
    main()

