
import json
import unittest

from datetime import datetime, timezone

import numpy as np
import pandas as pd

from tune_cold_start_v3 import (
    load,
    evaluate,
    BASELINE
)

from cold_start_ranker import OUT

from prepare_cold_start_v3 import sha


def main():

    if (OUT / "stage13_report.json").exists():

        raise FileExistsError(
            OUT / "stage13_report.json"
        )

    print("========== REGRESSION TESTS ==========")

    modules = [
        "test_geo_utils",
        "test_geo_filter",
        "test_candidate_service",
        "test_scoring_utils",
        "test_hybrid_ranker",
        "test_cold_start_ranker"
    ]

    suite = (
        unittest.defaultTestLoader
        .loadTestsFromNames(modules)
    )

    result = unittest.TextTestRunner(
        verbosity=1
    ).run(suite)

    assert result.wasSuccessful()

    assert result.testsRun >= 155

    assert not result.skipped

    assert not result.expectedFailures

    assert not result.unexpectedSuccesses

    print("\nAll regression tests passed.")

    rows, config = load()

    policy = json.loads(
        (OUT / "cold_policy.json").read_text()
    )

    assert policy["test_evaluated"] is False

    leaderboard = pd.read_csv(
        OUT / "cold_leaderboard.csv"
    )

    assert len(leaderboard) == 50

    assert (
        leaderboard["phase"] == "fallback"
    ).sum() == 44

    assert (
        leaderboard["phase"] == "mixed"
    ).sum() == 6

    print("\n========== POLICY COMPARISON ==========")

    previous = evaluate(
        rows,
        config,
        BASELINE
    )

    current = evaluate(
        rows,
        config,
        policy
    )

    assert len(previous) == len(current) == 5577

    # Fully warm contexts must remain unchanged.

    warm_indices = [
        i
        for i, row in enumerate(rows)
        if row["known_client"]
        and row["raw"]
        and all(
            value is not None
            for value in row["raw"]
        )
    ]

    assert warm_indices

    pd.testing.assert_frame_equal(
        previous.iloc[warm_indices],
        current.iloc[warm_indices]
    )

    print("Warm-only non-regression: OK")

    assert previous["eligible"].equals(
        current["eligible"]
    )

    print("Target coverage consistency: OK")

    all_rows = pd.concat(
        [
            previous.assign(method="stage12"),
            current.assign(method="stage13")
        ],
        ignore_index=True
    )

    assert len(all_rows) == 11154

    excluded = all_rows[
        ~all_rows["eligible"]
    ]

    assert excluded["ndcg"].eq(0).all()
    assert excluded["recall"].eq(0).all()

    print("Excluded target handling: OK")

    for column in (
        "ndcg",
        "recall",
        "precision",
        "mrr"
    ):

        assert np.isfinite(
            all_rows[column]
        ).all()

        assert all_rows[column].between(
            0.0, 1.0
        ).all()

    # Results by Cold Start segment.

    summary = all_rows.groupby(
        ["method", "segment"]
    ).agg(
        events=("ndcg", "size"),
        target_coverage=("eligible", "mean"),
        ndcg_at_5=("ndcg", "mean"),
        recall_at_5=("recall", "mean"),
        precision_at_5=("precision", "mean"),
        mrr_at_5=("mrr", "mean"),
        mean_distance_km=("distance", "mean")
    ).reset_index()

    by_seed = all_rows.groupby(
        ["method", "seed", "segment"]
    ).agg(
        events=("ndcg", "size"),
        ndcg_at_5=("ndcg", "mean"),
        recall_at_5=("recall", "mean")
    ).reset_index()

    global_summary = all_rows.groupby(
        "method"
    ).agg(
        events=("ndcg", "size"),
        ndcg_at_5=("ndcg", "mean"),
        recall_at_5=("recall", "mean"),
        precision_at_5=("precision", "mean"),
        mrr_at_5=("mrr", "mean"),
        mean_distance_km=("distance", "mean")
    ).reset_index()

    all_rows.to_csv(
        OUT / "cold_validation_details.csv",
        index=False
    )

    summary.to_csv(
        OUT / "cold_validation_summary.csv",
        index=False
    )

    by_seed.to_csv(
        OUT / "cold_by_seed.csv",
        index=False
    )

    global_summary.to_csv(
        OUT / "cold_global_summary.csv",
        index=False
    )

    comparison = {}

    for segment in sorted(
        summary["segment"].unique()
    ):

        before = summary[
            (summary["method"] == "stage12")
            & (summary["segment"] == segment)
        ].iloc[0]

        after = summary[
            (summary["method"] == "stage13")
            & (summary["segment"] == segment)
        ].iloc[0]

        comparison[segment] = {
            "events": int(after["events"]),
            "stage12_ndcg": float(
                before["ndcg_at_5"]
            ),
            "stage13_ndcg": float(
                after["ndcg_at_5"]
            ),
            "ndcg_difference": float(
                after["ndcg_at_5"]
                - before["ndcg_at_5"]
            ),
            "stage12_recall": float(
                before["recall_at_5"]
            ),
            "stage13_recall": float(
                after["recall_at_5"]
            )
        }

    report = {
        "version": "V3",
        "stage": "13",
        "status": "validated",
        "validated_at_utc": datetime.now(
            timezone.utc
        ).isoformat(),
        "synthetic_data": True,
        "simulation_contexts": len(rows),
        "experimental_models": 3,
        "configurations_tested": 50,
        "tests": {
            "executed": result.testsRun,
            "failures": len(result.failures),
            "errors": len(result.errors),
            "skipped": len(result.skipped)
        },
        "reference_policy": BASELINE,
        "selected_policy": policy,
        "comparison_by_segment": comparison,
        "fully_warm_contexts": len(warm_indices),
        "warm_only_unchanged": True,
        "target_coverage_unchanged": True,
        "test_evaluated": False,
        "production_model_retrained": False,
        "ready_for_stage14": True,
        "limitations": [
            "Synthetic data only",
            "Repeated simulations on the same validation events",
            "Selection and evaluation on validation",
            "No independent final test",
            "Mixed contexts may contain warm targets",
            "No real database integration"
        ]
    }

    report["artifact_sha256"] = {
        path.name: sha(path)
        for path in OUT.iterdir()
        if path.is_file()
    }

    with (OUT / "stage13_report.json").open("x") as file:

        json.dump(
            report,
            file,
            indent=4,
            allow_nan=False
        )

    print("\n========== RESULTS BY SEGMENT ==========")

    print(
        summary.round(6).to_string(index=False)
    )

    print("\n========== GLOBAL RESULTS ==========")

    print(
        global_summary.round(6).to_string(index=False)
    )

    print("\n========== STAGE 13 REPORT ==========")

    print(json.dumps(report, indent=4))

    print("\nStage 13 validated successfully.")


if __name__ == "__main__":
    main()

