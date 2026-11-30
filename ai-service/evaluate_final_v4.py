"""Final locked evaluation on the V4 test split."""

from pathlib import Path
import json

import numpy as np
import pandas as pd

from ranker_v4 import (
    RankerV4,
    HistoricalQuality,
    read_json,
    sha256,
)

from evaluate_v4 import (
    load_inputs,
    load_split,
    make_contexts,
    evaluate,
    summarize,
)


BASE = Path(__file__).resolve().parent
EVAL = BASE / "evaluation/v4"
MODEL = BASE / "models/v4/final"
OUT = EVAL / "final"


def bootstrap_comparison(details):
    subset = details.loc[
        (details["scenario"] == "general")
        & (details["k"] == 5)
    ]

    pivot = subset.pivot(
        index=["client_id", "event_id"],
        columns="method",
        values="ndcg",
    )

    rng = np.random.default_rng(42)

    comparisons = []

    for baseline in (
        "Random",
        "Popularity",
        "Nearest",
        "LightFM",
        "GeoQuality",
    ):
        differences = (
            pivot["Hybrid"] - pivot[baseline]
        )

        grouped = differences.groupby(
            level="client_id"
        ).agg(["sum", "count"])

        sums = grouped["sum"].to_numpy()
        counts = grouped["count"].to_numpy()

        estimates = []

        for _ in range(2000):
            indices = rng.integers(
                0, len(grouped),
                size=len(grouped),
            )

            estimates.append(
                sums[indices].sum()
                / counts[indices].sum()
            )

        lower, upper = np.quantile(
            estimates, [0.025, 0.975]
        )

        comparisons.append({
            "comparison": f"Hybrid - {baseline}",
            "ndcg_difference": float(
                differences.mean()
            ),
            "ci_95_lower": float(lower),
            "ci_95_upper": float(upper),
            "clients": len(grouped),
            "bootstrap_repetitions": 2000,
            "includes_zero": bool(
                lower <= 0 <= upper
            ),
        })

    return pd.DataFrame(comparisons)


def main():
    if OUT.exists():
        raise FileExistsError(OUT)

    report = read_json(
        MODEL / "training_report.json"
    )

    lock_path = (
        EVAL / "validation/locked_policy.json"
    )

    assert report["locked_policy_sha256"] == (
        sha256(lock_path)
    )

    assert report["test_used_for_training"] is False
    assert report["test_used_for_selection"] is False

    policy = read_json(
        MODEL / "hybrid_policy.json"
    )

    lock = read_json(lock_path)

    assert policy == lock["selected_genuine_hybrid"]

    ranker = RankerV4(
        model_dir=MODEL,
        policy=policy,
    )

    professionals, events = load_inputs()

    history = pd.concat(
        [
            load_split("train"),
            load_split("validation"),
        ],
        ignore_index=True,
    )

    test = load_split("test")

    assert len(history) == 7103
    assert len(test) == 2168

    assert history["interaction_date"].max() < (
        test["interaction_date"].min()
    )

    quality = HistoricalQuality(events)

    contexts = make_contexts(
        test,
        history,
        professionals,
        quality,
        ranker,
    )

    assert len(contexts) == 1752

    details = evaluate(
        contexts, ranker, policy
    )

    summary = summarize(details)

    segments = (
        details.loc[
            (details["scenario"] == "general")
            & (details["k"] == 5)
        ]
        .groupby(
            ["method", "segment"],
            as_index=False,
        )
        .agg(
            events=("event_id", "count"),
            precision=("precision", "mean"),
            recall=("recall", "mean"),
            ndcg=("ndcg", "mean"),
            mrr=("mrr", "mean"),
        )
    )

    comparisons = bootstrap_comparison(
        details
    )

    coverage = (
        details.loc[
            (details["method"] == "Hybrid")
            & (details["k"] == 5)
        ]
        .groupby("scenario", as_index=False)
        .agg(
            events=("event_id", "count"),
            target_coverage=(
                "target_eligible", "mean"
            ),
            candidate_coverage=(
                "candidate_count",
                lambda values: float(
                    (values > 0).mean()
                ),
            ),
            mean_candidates=(
                "candidate_count", "mean"
            ),
        )
    )

    OUT.mkdir(parents=True, exist_ok=False)

    files = {
        "test_details.csv": details,
        "test_summary.csv": summary,
        "test_segments.csv": segments,
        "test_bootstrap.csv": comparisons,
        "test_coverage.csv": coverage,
    }

    for name, frame in files.items():
        frame.to_csv(
            OUT / name, index=False
        )

    final_report = {
        "stage": "17.5",
        "version": "V4",
        "status": "test_evaluation_completed",
        "synthetic": True,
        "source": "PostgreSQL",
        "test_positive_events": len(test),
        "test_geolocated_events": len(contexts),
        "test_events_without_coordinates": (
            len(test) - len(contexts)
        ),
        "methods": 6,
        "test_used_for_training": False,
        "test_used_for_selection": False,
        "historical_ratings_only": True,
        "model_policy_locked": True,
        "policy": policy,
        "bootstrap_unit": "client",
        "multiple_comparison_correction": False,
        "independent_external_dataset": False,
        "artifact_sha256": {
            name: sha256(OUT / name)
            for name in files
        },
    }

    with (
        OUT / "test_report.json"
    ).open("x", encoding="utf-8") as file:
        json.dump(
            final_report,
            file,
            indent=2,
        )

    print("\n=== FINAL TEST TOP 5 ===")

    print(
        summary.loc[
            summary["k"] == 5
        ].to_string(index=False)
    )

    print("\n=== HYBRID COLD START SEGMENTS ===")

    print(
        segments.loc[
            segments["method"] == "Hybrid"
        ].to_string(index=False)
    )

    print("\n=== COVERAGE ===")
    print(coverage.to_string(index=False))

    print("\n=== BOOTSTRAP COMPARISONS ===")
    print(comparisons.to_string(index=False))

    print("\n=== FINAL TEST REPORT ===")
    print(json.dumps(final_report, indent=2))

    print("\nV4 FINAL TEST COMPLETED")


if __name__ == "__main__":
    main()
