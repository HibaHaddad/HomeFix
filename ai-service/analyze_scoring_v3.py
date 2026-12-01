
"""
HomeFix - Recommendation System V3
Stage 12.5.3 - Scoring analysis on Validation.

Uses:
    - Existing tuned LightFM model (EXP020)
    - Training-only mappings
    - CandidateService
    - Scoring utilities
    - Validation events only

No model training.
No hyperparameter optimization.
No test-set evaluation.
No existing artifact modification.
"""

import hashlib
import json
import pickle
from pathlib import Path
from time import perf_counter

import numpy as np
import pandas as pd

from candidate_service import CandidateService

from recommendation_config import (
    DEFAULT_SEARCH_RADIUS_KM,
    DEFAULT_TOP_K
)

from scoring_utils import (
    DEFAULT_GEO_TAU_KM,
    DEFAULT_ML_WEIGHT,
    DEFAULT_GEO_WEIGHT,
    DEFAULT_QUALITY_WEIGHT,
    normalize_ml_scores,
    compute_geo_scores,
    compute_quality_scores,
    combine_scores
)


# ==========================================================
# 1. CONFIGURATION
# ==========================================================

BASE = Path(__file__).resolve().parent

EVAL_DIR = BASE / "evaluation" / "v3"

MODEL_DIR = BASE / "models" / "v3" / "development"

OUT = EVAL_DIR / "scoring_analysis"

VALIDATION_FILE = EVAL_DIR / "validation_interactions.csv"

MAPPINGS_FILE = MODEL_DIR / "mappings.json"

MODEL_FILE = MODEL_DIR / "tuned" / "lightfm_model_v3.pkl"

CONFIG_FILE = MODEL_DIR / "tuned" / "model_config.json"

SPLIT_REPORT = EVAL_DIR / "split_report.json"

RADIUS = DEFAULT_SEARCH_RADIUS_KM

TOP_K = DEFAULT_TOP_K

EXPECTED_EVENTS = 1859

METHODS = (
    "Nearest",
    "LightFM_EXP020",
    "Hybrid_initial"
)

SCORE_COLUMNS = [
    "raw_ml_score",
    "ml_score",
    "distance_km",
    "geo_score",
    "avg_rating",
    "quality_score",
    "ml_contribution",
    "geo_contribution",
    "quality_contribution",
    "hybrid_score"
]


# ==========================================================
# 2. UTILITIES
# ==========================================================

def require(condition, message):

    if not condition:
        raise ValueError(message)


def read_json(path):

    with path.open("r", encoding="utf-8") as file:
        return json.load(file)


def sha256_file(path):

    digest = hashlib.sha256()

    with path.open("rb") as file:

        for block in iter(
            lambda: file.read(1024 * 1024),
            b""
        ):
            digest.update(block)

    return digest.hexdigest()


def write_json(path, data):

    with path.open("x", encoding="utf-8") as file:

        json.dump(
            data,
            file,
            indent=4,
            ensure_ascii=False,
            allow_nan=False
        )


def verify_manifest(path, required_paths):

    verified = set()

    for line in path.read_text(
        encoding="utf-8"
    ).splitlines():

        if not line.strip():
            continue

        expected, relative_path = line.split(
            maxsplit=1
        )

        relative_path = relative_path.lstrip("*")

        source = (BASE / relative_path).resolve()

        # Verify only the inputs needed for this analysis.
        # Do not read the test dataset.

        if source not in required_paths:
            continue

        require(
            sha256_file(source) == expected,
            f"Checksum mismatch: {source}"
        )

        verified.add(source)

    return verified


# ==========================================================
# 3. LOAD AND VERIFY INPUTS
# ==========================================================

def load_inputs():

    sources = [
        VALIDATION_FILE,
        MAPPINGS_FILE,
        MODEL_FILE,
        CONFIG_FILE,
        SPLIT_REPORT
    ]

    catalog_sources = [
        BASE / "data/v3/professionals_v3.csv",
        BASE / "data/v3/categories_v3.csv"
    ]

    sources.extend(catalog_sources)

    required_paths = {
        path.resolve() for path in sources
    }

    manifests = [
        EVAL_DIR / "split_checksums.sha256",
        EVAL_DIR / "dataset_checksums.sha256",
        MODEL_DIR / "matrix_checksums.sha256",
        EVAL_DIR / "hyperparameter_tuning"
        / "tuning_checksums.sha256"
    ]

    verified = set()

    for manifest in manifests:

        verified.update(
            verify_manifest(
                manifest,
                required_paths
            )
        )

    require(
        verified == required_paths,
        "Some required inputs were not verified."
    )

    validation = pd.read_csv(VALIDATION_FILE)

    mappings = read_json(MAPPINGS_FILE)

    config = read_json(CONFIG_FILE)

    # Only load a trusted, locally generated pickle.

    with MODEL_FILE.open("rb") as file:
        model = pickle.load(file)

    user_mapping = mappings["client_id_to_index"]

    item_mapping = mappings[
        "professional_id_to_index"
    ]

    required_columns = {
        "interaction_id",
        "client_id",
        "professional_id",
        "category_id",
        "service_latitude",
        "service_longitude",
        "interaction_date",
        "weight"
    }

    require(
        required_columns.issubset(validation.columns),
        "Missing validation columns."
    )

    require(
        len(validation) == EXPECTED_EVENTS,
        "Unexpected validation size."
    )

    require(
        not validation[
            list(required_columns)
        ].isna().any().any(),
        "Missing validation values."
    )

    require(
        validation["interaction_id"].is_unique,
        "Duplicate interaction IDs."
    )

    weights = validation["weight"].to_numpy(
        dtype=float
    )

    require(
        np.isfinite(weights).all()
        and np.all(weights > 0),
        "Invalid validation weights."
    )

    dates = pd.to_datetime(
        validation["interaction_date"],
        errors="raise"
    )

    require(
        dates.min() >= pd.Timestamp("2026-10-01")
        and dates.max() <= pd.Timestamp("2026-10-31"),
        "Validation period mismatch."
    )

    require(
        set(validation["client_id"]).issubset(
            user_mapping
        ),
        "Unexpected cold client in validation."
    )

    require(
        set(validation["professional_id"]).issubset(
            item_mapping
        ),
        "Unexpected cold professional in validation."
    )

    require(
        model.user_embeddings.shape[0]
        == len(user_mapping),
        "User mapping/model mismatch."
    )

    require(
        model.item_embeddings.shape[0]
        == len(item_mapping),
        "Item mapping/model mismatch."
    )

    require(
        sorted(user_mapping.values())
        == list(range(len(user_mapping))),
        "Invalid user indices."
    )

    require(
        sorted(item_mapping.values())
        == list(range(len(item_mapping))),
        "Invalid item indices."
    )

    validation = validation.sort_values(
        ["interaction_date", "interaction_id"]
    ).reset_index(drop=True)

    source_hashes = {
        str(path.relative_to(BASE)): sha256_file(path)
        for path in sources
    }

    return (
        validation,
        model,
        user_mapping,
        item_mapping,
        config,
        source_hashes
    )


# ==========================================================
# 4. SCORING
# ==========================================================

def score_candidates(
    candidates,
    client_id,
    model,
    user_mapping,
    item_mapping
):

    scored = candidates.copy()

    professional_ids = scored[
        "professional_id"
    ].tolist()

    unknown = set(professional_ids) - set(
        item_mapping
    )

    require(
        not unknown,
        f"Unexpected cold candidates: {unknown}"
    )

    require(
        scored["professional_id"].is_unique,
        "Duplicate candidate IDs."
    )

    item_indices = np.array(
        [
            item_mapping[professional_id]
            for professional_id in professional_ids
        ],
        dtype=np.int32
    )

    user_indices = np.full(
        len(scored),
        user_mapping[client_id],
        dtype=np.int32
    )

    raw = model.predict(
        user_ids=user_indices,
        item_ids=item_indices,
        num_threads=1
    )

    raw = np.asarray(
        raw,
        dtype=np.float64
    )

    require(
        raw.shape == (len(scored),),
        "Unexpected prediction shape."
    )

    require(
        np.isfinite(raw).all(),
        "Nonfinite LightFM predictions."
    )

    distances = scored[
        "distance_km"
    ].to_numpy(dtype=float)

    ratings = scored[
        "avg_rating"
    ].to_numpy(dtype=float)

    ml = normalize_ml_scores(raw)

    geo = compute_geo_scores(
        distances,
        tau_km=DEFAULT_GEO_TAU_KM
    )

    quality = compute_quality_scores(ratings)

    hybrid = combine_scores(
        ml,
        geo,
        quality,
        ml_weight=DEFAULT_ML_WEIGHT,
        geo_weight=DEFAULT_GEO_WEIGHT,
        quality_weight=DEFAULT_QUALITY_WEIGHT
    )

    scored["raw_ml_score"] = raw

    scored["ml_score"] = ml

    scored["geo_score"] = geo

    scored["quality_score"] = quality

    scored["ml_contribution"] = (
        DEFAULT_ML_WEIGHT * ml
    )

    scored["geo_contribution"] = (
        DEFAULT_GEO_WEIGHT * geo
    )

    scored["quality_contribution"] = (
        DEFAULT_QUALITY_WEIGHT * quality
    )

    scored["hybrid_score"] = hybrid

    for scores in (ml, geo, quality, hybrid):

        require(
            len(scores) == len(scored),
            "Score length mismatch."
        )

        require(
            np.isfinite(scores).all(),
            "Nonfinite normalized scores."
        )

        require(
            np.all(scores >= 0)
            and np.all(scores <= 1),
            "Normalized score outside [0, 1]."
        )

    np.testing.assert_allclose(
        hybrid,
        scored["ml_contribution"]
        + scored["geo_contribution"]
        + scored["quality_contribution"],
        rtol=0,
        atol=1e-12
    )

    require(
        np.all(
            scored["distance_km"]
            <= RADIUS + 1e-9
        ),
        "Search radius violation."
    )

    require(
        np.all(
            scored["distance_km"]
            <= scored["service_radius_km"] + 1e-9
        ),
        "Professional radius violation."
    )

    return scored


# ==========================================================
# 5. RANKING
# ==========================================================

def build_rankings(scored):

    if scored.empty:

        return {
            method: scored.copy()
            for method in METHODS
        }

    return {

        "Nearest": scored.sort_values(
            ["distance_km", "professional_id"],
            ascending=[True, True]
        ),

        "LightFM_EXP020": scored.sort_values(
            ["raw_ml_score", "professional_id"],
            ascending=[False, True]
        ),

        "Hybrid_initial": scored.sort_values(
            ["hybrid_score", "professional_id"],
            ascending=[False, True]
        )
    }


def evaluate_ranking(
    ranking,
    target_id,
    interaction_id,
    method,
    target_eligible
):

    ids = ranking["professional_id"].tolist()

    rank = (
        ids.index(target_id) + 1
        if target_id in ids
        else None
    )

    top = ranking.head(TOP_K)

    hit = int(
        rank is not None and rank <= TOP_K
    )

    ndcg = (
        float(1.0 / np.log2(rank + 1))
        if hit
        else 0.0
    )

    reciprocal_rank = (
        float(1.0 / rank)
        if hit
        else 0.0
    )

    return {
        "interaction_id": interaction_id,
        "method": method,
        "target_eligible": target_eligible,
        "candidate_count": len(ranking),
        "returned_count": len(top),
        "target_rank": rank,
        "hit_at_5": hit,
        "precision_at_5": hit / TOP_K,
        "recall_at_5": float(hit),
        "ndcg_at_5": ndcg,
        "mrr_at_5": reciprocal_rank,
        "mean_top5_distance_km": (
            float(top["distance_km"].mean())
            if not top.empty
            else None
        )
    }


# ==========================================================
# 6. VALIDATION CONTEXT ANALYSIS
# ==========================================================

def analyze_validation(
    validation,
    model,
    user_mapping,
    item_mapping
):

    service = CandidateService()

    context_rows = []

    candidate_frames = []

    metric_rows = []

    start = perf_counter()

    for index, event in enumerate(
        validation.itertuples(index=False),
        start=1
    ):

        candidates, metadata = service.get_candidates(
            client_id=event.client_id,
            category_id=event.category_id,
            latitude=float(event.service_latitude),
            longitude=float(event.service_longitude),
            search_radius_km=RADIUS,
            limit=TOP_K,
            as_of=str(event.interaction_date)
        )

        count = len(candidates)

        require(
            count == metadata["candidate_count"],
            "Candidate metadata mismatch."
        )

        require(
            not metadata["radius_expanded"],
            "Unexpected radius expansion."
        )

        target_eligible = (
            event.professional_id
            in set(candidates["professional_id"])
        )

        context = {
            "interaction_id": event.interaction_id,
            "client_id": event.client_id,
            "category_id": event.category_id,
            "interaction_date": event.interaction_date,
            "target_professional_id": (
                event.professional_id
            ),
            "candidate_count": count,
            "target_eligible": target_eligible,
            "empty_context": count == 0,
            "single_candidate": count == 1,
            "neutral_ml_context": False,
            "constant_ml_context": False,
            "top1_changed_vs_ml": False,
            "top1_changed_vs_nearest": False,
            "top5_set_changed_vs_ml": False,
            "raw_ml_min": None,
            "raw_ml_max": None,
            "raw_ml_std": None
        }

        if count > 0:

            scored = score_candidates(
                candidates,
                event.client_id,
                model,
                user_mapping,
                item_mapping
            )

            raw = scored[
                "raw_ml_score"
            ].to_numpy()

            normalized = scored[
                "ml_score"
            ].to_numpy()

            neutral = bool(
                np.all(normalized == 0.5)
            )

            context.update({
                "neutral_ml_context": neutral,
                "constant_ml_context": (
                    count > 1 and neutral
                ),
                "raw_ml_min": float(raw.min()),
                "raw_ml_max": float(raw.max()),
                "raw_ml_std": float(raw.std())
            })

            rankings = build_rankings(scored)

            ml_ids = rankings[
                "LightFM_EXP020"
            ]["professional_id"].tolist()

            geo_ids = rankings[
                "Nearest"
            ]["professional_id"].tolist()

            hybrid_ids = rankings[
                "Hybrid_initial"
            ]["professional_id"].tolist()

            context.update({
                "top1_changed_vs_ml": (
                    hybrid_ids[0] != ml_ids[0]
                ),
                "top1_changed_vs_nearest": (
                    hybrid_ids[0] != geo_ids[0]
                ),
                "top5_set_changed_vs_ml": (
                    set(hybrid_ids[:TOP_K])
                    != set(ml_ids[:TOP_K])
                )
            })

            for method, ranking in rankings.items():

                rank_map = {
                    professional_id: rank
                    for rank, professional_id
                    in enumerate(
                        ranking["professional_id"],
                        start=1
                    )
                }

                scored[f"rank_{method}"] = (
                    scored["professional_id"].map(
                        rank_map
                    )
                )

            scored["interaction_id"] = (
                event.interaction_id
            )

            scored["client_id"] = event.client_id

            scored["is_target"] = (
                scored["professional_id"]
                == event.professional_id
            )

            columns = [
                "interaction_id",
                "client_id",
                "professional_id",
                "category_id",
                "is_target"
            ] + SCORE_COLUMNS + [
                f"rank_{method}"
                for method in METHODS
            ]

            candidate_frames.append(
                scored[columns].copy()
            )

        else:

            rankings = build_rankings(candidates)

        for method, ranking in rankings.items():

            metric_rows.append(
                evaluate_ranking(
                    ranking,
                    event.professional_id,
                    event.interaction_id,
                    method,
                    target_eligible
                )
            )

        context_rows.append(context)

        if index % 250 == 0 or index == len(validation):

            print(
                f"Contexts analyzed: "
                f"{index}/{len(validation)}"
            )

    contexts = pd.DataFrame(context_rows)

    require(
        bool(candidate_frames),
        "No eligible candidates in validation."
    )

    details = pd.concat(
        candidate_frames,
        ignore_index=True
    )

    metrics = pd.DataFrame(metric_rows)

    duration = perf_counter() - start

    return contexts, details, metrics, duration


# ==========================================================
# 7. SCORE DISTRIBUTIONS
# ==========================================================

def summarize_distributions(details):

    rows = []

    for column in SCORE_COLUMNS:

        values = details[column].to_numpy(
            dtype=float
        )

        require(
            np.isfinite(values).all(),
            f"Invalid distribution: {column}"
        )

        rows.append({
            "component": column,
            "count": len(values),
            "min": float(values.min()),
            "p05": float(np.quantile(values, 0.05)),
            "p25": float(np.quantile(values, 0.25)),
            "median": float(np.median(values)),
            "mean": float(values.mean()),
            "p75": float(np.quantile(values, 0.75)),
            "p95": float(np.quantile(values, 0.95)),
            "max": float(values.max()),
            "std": float(values.std())
        })

    return pd.DataFrame(rows)


# ==========================================================
# 8. EXPLORATORY METRICS
# ==========================================================

def summarize_metrics(metrics):

    rows = []

    metric_columns = [
        "hit_at_5",
        "precision_at_5",
        "recall_at_5",
        "ndcg_at_5",
        "mrr_at_5",
        "returned_count",
        "mean_top5_distance_km"
    ]

    scopes = {
        "all_events": metrics,
        "eligible_targets_only": metrics[
            metrics["target_eligible"]
        ]
    }

    for scope, frame in scopes.items():

        for method, group in frame.groupby("method"):

            row = {
                "scope": scope,
                "method": method,
                "events": len(group)
            }

            for column in metric_columns:

                value = group[column].mean()

                row[column] = (
                    float(value)
                    if pd.notna(value)
                    else None
                )

            rows.append(row)

    return pd.DataFrame(rows)


# ==========================================================
# 9. INDEPENDENT CONSISTENCY CHECKS
# ==========================================================

def validate_results(
    validation,
    contexts,
    details,
    metrics
):

    require(
        len(contexts) == len(validation),
        "Context count mismatch."
    )

    require(
        contexts["interaction_id"].is_unique,
        "Duplicate contexts."
    )

    require(
        len(metrics) == len(validation) * len(METHODS),
        "Metric count mismatch."
    )

    require(
        len(details) == contexts["candidate_count"].sum(),
        "Candidate count mismatch."
    )

    require(
        not details.duplicated(
            ["interaction_id", "professional_id"]
        ).any(),
        "Duplicate candidate rows."
    )

    require(
        int(details["is_target"].sum())
        == int(contexts["target_eligible"].sum()),
        "Target coverage mismatch."
    )

    excluded = metrics[
        ~metrics["target_eligible"]
    ]

    require(
        excluded["hit_at_5"].eq(0).all(),
        "Excluded target received a hit."
    )

    require(
        excluded["ndcg_at_5"].eq(0).all(),
        "Excluded target received a ranking score."
    )

    require(
        metrics["returned_count"].le(TOP_K).all(),
        "Top-K violation."
    )

    for method in METHODS:

        ranks = details.groupby(
            "interaction_id"
        )[f"rank_{method}"]

        require(
            ranks.min().eq(1).all(),
            "Invalid minimum rank."
        )

        require(
            ranks.max().eq(ranks.size()).all(),
            "Invalid maximum rank."
        )

        require(
            ranks.nunique().eq(ranks.size()).all(),
            "Duplicate ranks."
        )

    print("Result consistency checks: OK")


# ==========================================================
# 10. REPORT
# ==========================================================

def build_report(
    contexts,
    details,
    summary,
    duration,
    config,
    source_hashes
):

    total = len(contexts)

    nonempty = contexts[
        ~contexts["empty_context"]
    ]

    eligible = int(
        contexts["target_eligible"].sum()
    )

    def percentage(count, denominator):

        return (
            float(100.0 * count / denominator)
            if denominator
            else 0.0
        )

    global_metrics = {}

    for row in summary[
        summary["scope"] == "all_events"
    ].to_dict("records"):

        method = row.pop("method")

        row.pop("scope")

        global_metrics[method] = {
            key: (
                None if pd.isna(value) else value
            )
            for key, value in row.items()
        }

    contribution_means = {
        "ml": float(
            details["ml_contribution"].mean()
        ),
        "geo": float(
            details["geo_contribution"].mean()
        ),
        "quality": float(
            details["quality_contribution"].mean()
        )
    }

    return {
        "version": "V3",
        "stage": "12.5.3",
        "synthetic_data": True,
        "analysis_split": "validation",
        "validation_events": total,
        "candidate_rows": len(details),
        "unique_candidate_professionals": int(
            details["professional_id"].nunique()
        ),
        "configuration": {
            "search_radius_km": float(RADIUS),
            "top_k": int(TOP_K),
            "geo_tau_km": DEFAULT_GEO_TAU_KM,
            "ml_weight": DEFAULT_ML_WEIGHT,
            "geo_weight": DEFAULT_GEO_WEIGHT,
            "quality_weight": DEFAULT_QUALITY_WEIGHT
        },
        "coverage": {
            "nonempty_contexts": len(nonempty),
            "empty_contexts": int(
                contexts["empty_context"].sum()
            ),
            "candidate_coverage_pct": percentage(
                len(nonempty),
                total
            ),
            "eligible_targets": eligible,
            "excluded_targets": total - eligible,
            "target_coverage_pct": percentage(
                eligible,
                total
            ),
            "mean_candidates": float(
                contexts["candidate_count"].mean()
            ),
            "contexts_with_at_least_5_candidates": int(
                contexts["candidate_count"].ge(5).sum()
            )
        },
        "normalization": {
            "single_candidate_contexts": int(
                contexts["single_candidate"].sum()
            ),
            "neutral_ml_contexts": int(
                contexts["neutral_ml_context"].sum()
            ),
            "constant_ml_multi_candidate_contexts": int(
                contexts["constant_ml_context"].sum()
            ),
            "all_scores_finite": True,
            "normalized_scores_in_unit_interval": True
        },
        "ranking_changes": {
            "top1_changed_vs_ml_pct": percentage(
                nonempty["top1_changed_vs_ml"].sum(),
                len(nonempty)
            ),
            "top1_changed_vs_nearest_pct": percentage(
                nonempty["top1_changed_vs_nearest"].sum(),
                len(nonempty)
            ),
            "top5_set_changed_vs_ml_pct": percentage(
                nonempty["top5_set_changed_vs_ml"].sum(),
                len(nonempty)
            )
        },
        "mean_weighted_contributions": (
            contribution_means
        ),
        "exploratory_metrics_all_events": (
            global_metrics
        ),
        "analysis_duration_seconds": float(duration),
        "loaded_model_configuration": config,
        "source_sha256": source_hashes,
        "model_trained": False,
        "test_evaluated": False,
        "weights_optimized": False,
        "tau_optimized": False,
        "automatic_radius_expansion": False,
        "cold_start_evaluated": False,
        "limitations": [
            "Synthetic data only",
            "Single positive target per event",
            "Event-level macro averaging",
            "Candidate-level distribution statistics",
            "Provisional hybrid weights",
            "Straight-line geographical distance",
            "Validation is not an independent final test"
        ]
    }


# ==========================================================
# 11. MAIN
# ==========================================================

def main():

    print("========== HOMEFIX V3 ==========")

    print("Stage 12.5.3 - Scoring analysis")

    require(
        TOP_K == 5,
        "This analysis expects Top-K = 5."
    )

    if OUT.exists():

        raise FileExistsError(
            f"Output directory already exists: {OUT}"
        )

    (
        validation,
        model,
        user_mapping,
        item_mapping,
        config,
        source_hashes
    ) = load_inputs()

    print("\nInput integrity: OK")

    print("Validation events:", len(validation))

    print("Known clients:", len(user_mapping))

    print("Known professionals:", len(item_mapping))

    print("Model configuration:")

    print(json.dumps(config, indent=2))

    print("\nAnalyzing validation contexts...")

    (
        contexts,
        details,
        metrics,
        duration
    ) = analyze_validation(
        validation,
        model,
        user_mapping,
        item_mapping
    )

    validate_results(
        validation,
        contexts,
        details,
        metrics
    )

    distributions = summarize_distributions(
        details
    )

    summary = summarize_metrics(metrics)

    report = build_report(
        contexts,
        details,
        summary,
        duration,
        config,
        source_hashes
    )

    # Save only after all calculations and checks succeed.

    OUT.mkdir(parents=True, exist_ok=False)

    outputs = {
        "scoring_contexts.csv": contexts,
        "candidate_scores.csv": details,
        "score_distributions.csv": distributions,
        "exploratory_metrics.csv": metrics,
        "exploratory_summary.csv": summary
    }

    for filename, frame in outputs.items():

        frame.to_csv(
            OUT / filename,
            index=False,
            encoding="utf-8-sig"
        )

    report["artifact_sha256"] = {
        filename: sha256_file(OUT / filename)
        for filename in outputs
    }

    write_json(
        OUT / "scoring_analysis_report.json",
        report
    )

    print("\n========== SCORE DISTRIBUTIONS ==========")

    print(
        distributions.round(6).to_string(
            index=False
        )
    )

    print("\n========== EXPLORATORY METRICS ==========")

    print(
        summary.round(6).to_string(
            index=False
        )
    )

    print("\n========== COVERAGE ==========")

    print(
        json.dumps(
            report["coverage"],
            indent=2
        )
    )

    print("\n========== NORMALIZATION ==========")

    print(
        json.dumps(
            report["normalization"],
            indent=2
        )
    )

    print("\n========== RANKING CHANGES ==========")

    print(
        json.dumps(
            report["ranking_changes"],
            indent=2
        )
    )

    print("\nAnalysis duration:", round(duration, 3), "s")

    print("Output directory:", OUT)

    print("\nScoring analysis completed successfully.")


if __name__ == "__main__":

    main()

