
"""
HomeFix V3 - Stage 15
Final metrics, coverage and paired bootstrap.
"""

import numpy as np
import pandas as pd

from prepare_final_data_v3 import (
    FINAL_EVAL,
    DATA,
    read_json,
    write_json,
    require,
    sha
)


def summarize(frame, group_columns):

    return frame.groupby(
        group_columns,
        dropna=False
    ).agg(
        events=("ndcg", "size"),
        clients=("client_id", "nunique"),
        precision=("precision", "mean"),
        recall=("recall", "mean"),
        ndcg=("ndcg", "mean"),
        mrr=("mrr", "mean"),
        mean_distance_km=("mean_distance_km", "mean"),
        mean_returned=("returned_count", "mean"),
        target_coverage=("target_eligible", "mean"),
        ml_score_coverage=("ml_score_coverage", "mean"),
        mean_ranking_ms=("ranking_ms", "mean"),
        p95_ranking_ms=(
            "ranking_ms",
            lambda values: values.quantile(0.95)
        )
    ).reset_index()


def paired_bootstrap(
    frame,
    reference,
    comparison,
    repetitions,
    seed
):

    subset = frame[
        frame.method.isin(
            [reference, comparison]
        )
    ]

    pivot = subset.pivot(
        index=["client_id", "interaction_id"],
        columns="method",
        values="ndcg"
    )

    require(
        not pivot.isna().any().any(),
        "Unpaired bootstrap observations"
    )

    pivot["difference"] = (
        pivot[reference] - pivot[comparison]
    )

    grouped = pivot.groupby(
        level="client_id"
    ).agg(
        reference_sum=(reference, "sum"),
        comparison_sum=(comparison, "sum"),
        difference_sum=("difference", "sum"),
        events=("difference", "size")
    )

    counts = grouped.events.to_numpy(dtype=float)

    ref = grouped.reference_sum.to_numpy()

    comp = grouped.comparison_sum.to_numpy()

    diff = grouped.difference_sum.to_numpy()

    rng = np.random.default_rng(seed)

    n = len(grouped)

    sampled = rng.integers(
        0,
        n,
        size=(repetitions, n)
    )

    denominator = counts[sampled].sum(axis=1)

    ref_samples = (
        ref[sampled].sum(axis=1) / denominator
    )

    comp_samples = (
        comp[sampled].sum(axis=1) / denominator
    )

    diff_samples = (
        diff[sampled].sum(axis=1) / denominator
    )

    lower, upper = np.quantile(
        diff_samples,
        [0.025, 0.975]
    )

    interpretation = (
        "positive_interval"
        if lower > 0
        else (
            "negative_interval"
            if upper < 0
            else "interval_includes_zero"
        )
    )

    return {
        "reference": reference,
        "comparison": comparison,
        "clients": n,
        "events": int(counts.sum()),
        "reference_ndcg": float(
            ref.sum() / counts.sum()
        ),
        "comparison_ndcg": float(
            comp.sum() / counts.sum()
        ),
        "ndcg_difference": float(
            diff.sum() / counts.sum()
        ),
        "reference_ci_lower": float(
            np.quantile(ref_samples, 0.025)
        ),
        "reference_ci_upper": float(
            np.quantile(ref_samples, 0.975)
        ),
        "comparison_ci_lower": float(
            np.quantile(comp_samples, 0.025)
        ),
        "comparison_ci_upper": float(
            np.quantile(comp_samples, 0.975)
        ),
        "difference_ci_lower": float(lower),
        "difference_ci_upper": float(upper),
        "interpretation": interpretation,
        "bootstrap_repetitions": repetitions
    }


def main():

    if (FINAL_EVAL / "analysis_report.json").exists():

        raise FileExistsError(
            FINAL_EVAL / "analysis_report.json"
        )

    protocol = read_json(
        FINAL_EVAL / "locked_protocol.json"
    )

    evaluation = read_json(
        FINAL_EVAL / "test_evaluation_report.json"
    )

    for name, digest in (
        evaluation["artifact_sha256"].items()
    ):

        require(
            sha(FINAL_EVAL / name) == digest,
            "Evaluation artifact changed"
        )

    details = pd.read_csv(
        FINAL_EVAL / "test_details.csv"
    )

    contexts = pd.read_csv(
        FINAL_EVAL / "test_contexts.csv"
    )

    summary_frames = []

    for scope, frame in (
        ("all_events", details),
        (
            "eligible_targets_only",
            details[details.target_eligible]
        )
    ):

        result = summarize(
            frame,
            ["mode", "method", "k"]
        )

        result["scope"] = scope

        summary_frames.append(result)

    summary = pd.concat(
        summary_frames,
        ignore_index=True
    )

    segments = summarize(
        details,
        ["mode", "segment", "method", "k"]
    )

    coverage = contexts.assign(
        nonempty=contexts.candidate_count.gt(0),
        enough_top5=contexts.candidate_count.ge(5)
    ).groupby(
        ["mode", "segment"]
    ).agg(
        events=("interaction_id", "size"),
        candidate_coverage=("nonempty", "mean"),
        target_coverage=("target_eligible", "mean"),
        top5_coverage=("enough_top5", "mean"),
        mean_candidates=("candidate_count", "mean"),
        mean_filter_ms=("candidate_filter_ms", "mean"),
        p95_filter_ms=(
            "candidate_filter_ms",
            lambda values: values.quantile(0.95)
        )
    ).reset_index()

    # Client-macro metrics, separate from event-macro.

    client_metrics = details.groupby(
        ["mode", "method", "k", "client_id"]
    )[
        ["precision", "recall", "ndcg", "mrr"]
    ].mean().reset_index()

    client_macro = client_metrics.groupby(
        ["mode", "method", "k"]
    )[
        ["precision", "recall", "ndcg", "mrr"]
    ].mean().reset_index()

    # Catalog coverage relative to approved catalog
    # available by the end of the test period.

    catalog = pd.read_csv(
        DATA / "professionals_v3.csv"
    )

    catalog = catalog[
        catalog.approved.astype(str)
        .str.lower().eq("true")
        & (
            pd.to_datetime(catalog.registered_date)
            <= pd.Timestamp("2026-11-22")
        )
    ]

    catalog_ids = set(catalog.professional_id)

    catalog_rows = []

    for keys, frame in details.groupby(
        ["mode", "method", "k"]
    ):

        mode, method, k = keys

        if method == "Random":

            # Random is averaged over repetitions;
            # no single top-K list is stored.

            continue

        recommended = {
            pid
            for value in frame.top_k_ids.dropna()
            for pid in str(value).split("|")
            if pid
        }

        require(
            recommended.issubset(catalog_ids),
            "Invalid catalog recommendation"
        )

        catalog_rows.append({
            "mode": mode,
            "method": method,
            "k": k,
            "unique_recommended": len(recommended),
            "approved_catalog_size": len(catalog_ids),
            "catalog_coverage": (
                len(recommended) / len(catalog_ids)
            )
        })

    catalog_coverage = pd.DataFrame(catalog_rows)

    # Primary comparison: General NDCG@5.
    # No model selection based on these results.

    primary = details[
        details["mode"].eq("general")
        & details.k.eq(5)
    ]

    bootstrap_rows = []

    for comparison in protocol["methods"]:

        if comparison == "Stage13":
            continue

        bootstrap_rows.append(
            paired_bootstrap(
                primary,
                "Stage13",
                comparison,
                protocol["bootstrap_repetitions"],
                protocol["random_seed"]
            )
        )

    bootstrap = pd.DataFrame(bootstrap_rows)

    # End-to-end local computation estimate for Stage13.

    selected = primary[
        primary.method.eq("Stage13")
    ].copy()

    selected["total_ms"] = (
        selected.candidate_filter_ms
        + selected.ranking_ms
    )

    latency = {
        "method": "Stage13",
        "contexts": len(selected),
        "mean_ms": float(selected.total_ms.mean()),
        "median_ms": float(selected.total_ms.median()),
        "p95_ms": float(
            selected.total_ms.quantile(0.95)
        ),
        "max_ms": float(selected.total_ms.max()),
        "includes": [
            "candidate_filtering",
            "ranking"
        ],
        "excludes": [
            "model_loading",
            "database_access",
            "network",
            "HTTP_serialization"
        ]
    }

    outputs = {
        "test_summary.csv": summary,
        "test_segment_summary.csv": segments,
        "test_coverage.csv": coverage,
        "test_client_macro.csv": client_macro,
        "test_catalog_coverage.csv": catalog_coverage,
        "test_bootstrap_comparison.csv": bootstrap
    }

    for filename, frame in outputs.items():

        path = FINAL_EVAL / filename

        if path.exists():
            raise FileExistsError(path)

        frame.to_csv(path, index=False)

    write_json(
        FINAL_EVAL / "latency_report.json",
        latency
    )

    general = summary[
        summary.scope.eq("all_events")
        & summary["mode"].eq("general")
        & summary.k.eq(5)
    ].sort_values(
        "ndcg",
        ascending=False
    )

    discovery = summary[
        summary.scope.eq("all_events")
        & summary["mode"].eq("discovery")
        & summary.k.eq(5)
    ].sort_values(
        "ndcg",
        ascending=False
    )

    report = {
        "stage": "15.5",
        "selected_method": "Stage13",
        "best_observed_test_method": str(
            general.iloc[0].method
        ),
        "selection_changed": False,
        "bootstrap_repetitions": (
            protocol["bootstrap_repetitions"]
        ),
        "bootstrap_unit": "client",
        "confidence_level": 0.95,
        "bootstrap_method": (
            "paired_cluster_percentile"
        ),
        "multiple_comparison_adjustment": False,
        "latency": latency,
        "test_used_for_selection": False,
        "artifact_sha256": {
            filename: sha(FINAL_EVAL / filename)
            for filename in (
                *outputs.keys(),
                "latency_report.json"
            )
        }
    }

    write_json(
        FINAL_EVAL / "analysis_report.json",
        report
    )

    columns = [
        "method",
        "events",
        "precision",
        "recall",
        "ndcg",
        "mrr",
        "mean_distance_km"
    ]

    print("\n========== GENERAL TOP 5 ==========")

    print(
        general[columns].round(6)
        .to_string(index=False)
    )

    print("\n========== DISCOVERY TOP 5 ==========")

    print(
        discovery[columns].round(6)
        .to_string(index=False)
    )

    print("\n========== COLD START SEGMENTS ==========")

    print(
        segments[
            segments["mode"].eq("general")
            & segments.k.eq(5)
            & segments.method.isin([
                "Stage13",
                "Nearest",
                "M3_Hybrid"
            ])
        ].round(6).to_string(index=False)
    )

    print("\n========== BOOTSTRAP ==========")

    print(
        bootstrap.round(6).to_string(index=False)
    )

    print("\n========== LATENCY ==========")

    print(latency)

    print("\nFinal result analysis completed.")


if __name__ == "__main__":
    main()

