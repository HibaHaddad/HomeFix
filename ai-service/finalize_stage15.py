
"""
HomeFix V3 - Stage 15
Final scientific and technical validation.
"""

from datetime import datetime, timezone

import numpy as np
import pandas as pd

from prepare_final_data_v3 import (
    FINAL_EVAL,
    FINAL_MODELS,
    CONFIG_PATHS,
    VARIANTS,
    read_json,
    write_json,
    require,
    sha
)


def main():

    destination = FINAL_EVAL / "stage15_report.json"

    if destination.exists():

        raise FileExistsError(destination)

    protocol = read_json(
        FINAL_EVAL / "locked_protocol.json"
    )

    preparation = read_json(
        FINAL_EVAL / "preparation_report.json"
    )

    evaluation = read_json(
        FINAL_EVAL / "test_evaluation_report.json"
    )

    analysis = read_json(
        FINAL_EVAL / "analysis_report.json"
    )

    tests = read_json(
        FINAL_EVAL / "test_report.json"
    )

    require(
        tests["executed"] >= 190,
        "Incomplete test suite"
    )

    for key in (
        "failures",
        "errors",
        "skipped",
        "expected_failures",
        "unexpected_successes"
    ):

        require(
            tests[key] == 0,
            f"Test issue: {key}"
        )

    for name, path in CONFIG_PATHS.items():

        require(
            sha(path)
            == protocol["configuration_sha256"][name],
            "Locked configuration changed"
        )

    for report in (
        preparation,
        evaluation,
        analysis
    ):

        for filename, digest in (
            report["artifact_sha256"].items()
        ):

            require(
                sha(FINAL_EVAL / filename) == digest,
                f"Artifact changed: {filename}"
            )

    require(
        preparation["development_events"] == 7438,
        "Unexpected training size"
    )

    require(
        evaluation["test_events"] == 2352,
        "Unexpected Test size"
    )

    require(
        evaluation["geo_violations"] == 0,
        "Geographic violations detected"
    )

    require(
        evaluation["test_used_for_training"] is False,
        "Test training leakage"
    )

    require(
        analysis["selection_changed"] is False,
        "Post-test model selection"
    )

    for name in VARIANTS:

        folder = FINAL_MODELS / name

        report = read_json(
            folder / "training_report.json"
        )

        require(
            report["test_used_for_training"] is False,
            "Invalid training source"
        )

        require(
            report["hyperparameters_changed"] is False,
            "Hyperparameters changed"
        )

        require(
            sha(folder / "model.pkl")
            == report["model_sha256"],
            "Final model changed"
        )

    details = pd.read_csv(
        FINAL_EVAL / "test_details.csv"
    )

    contexts = pd.read_csv(
        FINAL_EVAL / "test_contexts.csv"
    )

    summary = pd.read_csv(
        FINAL_EVAL / "test_summary.csv"
    )

    bootstrap = pd.read_csv(
        FINAL_EVAL / "test_bootstrap_comparison.csv"
    )

    general = summary[
        summary.scope.eq("all_events")
        & summary["mode"].eq("general")
        & summary.k.eq(5)
    ].copy()

    require(
        len(general) == 9,
        "Missing methods"
    )

    require(
        general.events.eq(2352).all(),
        "Unfair evaluation event counts"
    )

    require(
        len(details)
        == len(contexts) * 9 * 2,
        "Incomplete evaluation"
    )

    require(
        (
            details.returned_count <= details.k
        ).all(),
        "Top-K violation"
    )

    require(
        (
            details.returned_count
            <= details.candidate_count
        ).all(),
        "Candidate count violation"
    )

    require(
        details.loc[
            ~details.target_eligible,
            "ndcg"
        ].eq(0).all(),
        "Invalid excluded target metric"
    )

    np.testing.assert_allclose(
        details.precision,
        details.recall / details.k,
        atol=1e-10,
        rtol=0
    )

    general_contexts = contexts[
        contexts["mode"].eq("general")
    ]

    actual_segments = {
        name: int(count)
        for name, count in (
            general_contexts.segment.value_counts().items()
        )
    }

    expected_segments = {
        "warm_warm": 1747,
        "cold_warm": 460,
        "warm_cold": 113,
        "cold_cold": 32
    }

    require(
        actual_segments == expected_segments,
        "Unexpected cold-start segmentation"
    )

    selected = general[
        general.method.eq("Stage13")
    ].iloc[0]

    nearest = general[
        general.method.eq("Nearest")
    ].iloc[0]

    comparison = bootstrap[
        bootstrap.comparison.eq("Nearest")
    ].iloc[0]

    selected_metrics = {
        key: float(selected[key])
        for key in (
            "precision",
            "recall",
            "ndcg",
            "mrr",
            "mean_distance_km"
        )
    }

    report = {
        "version": "V3",
        "stage": "15",
        "status": "validated",
        "validated_at_utc": datetime.now(
            timezone.utc
        ).isoformat(),
        "synthetic_data": True,
        "training_events": 7438,
        "training_pairs": preparation["distinct_pairs"],
        "test_events": 2352,
        "discovery_contexts": (
            evaluation["discovery_contexts"]
        ),
        "test_segments": actual_segments,
        "selected_method": "Stage13",
        "selection_split": "validation",
        "best_observed_test_method": (
            analysis["best_observed_test_method"]
        ),
        "selection_changed_after_test": False,
        "selected_general_top5": selected_metrics,
        "nearest_general_ndcg_at_5": float(
            nearest.ndcg
        ),
        "stage13_vs_nearest": {
            "ndcg_difference": float(
                comparison.ndcg_difference
            ),
            "confidence_interval_95": [
                float(comparison.difference_ci_lower),
                float(comparison.difference_ci_upper)
            ],
            "interpretation": str(
                comparison.interpretation
            )
        },
        "candidate_coverage": float(
            general_contexts.candidate_count.gt(0).mean()
        ),
        "target_coverage": float(
            general_contexts.target_eligible.mean()
        ),
        "geo_violations": 0,
        "tests": tests,
        "latency": analysis["latency"],
        "test_used_for_training": False,
        "test_used_for_selection": False,
        "test_evaluated": True,
        "ready_for_stage16": True,
        "limitations": [
            "Synthetic interactions and profiles",
            "Synthetic generator favors geographical proximity",
            "Single observed target per event",
            "Unobserved interactions are not verified negatives",
            "Static profile attributes",
            "Fixed EXP020 hyperparameters for feature variants",
            "Bootstrap intervals conditional on the dataset",
            "No multiple comparison adjustment",
            "No real database or network latency measured",
            "No evidence of real-world business impact yet"
        ],
        "artifact_sha256": {
            path.name: sha(path)
            for path in FINAL_EVAL.iterdir()
            if path.is_file()
        }
    }

    write_json(destination, report)

    print("\n========== FINAL STAGE 15 REPORT ==========")

    print(
        destination.read_text(
            encoding="utf-8"
        )
    )

    print("\nStage 15 validated successfully.")


if __name__ == "__main__":
    main()

