"""Temporal evaluation of HomeFix V4."""

from pathlib import Path
import hashlib
import json

import numpy as np
import pandas as pd

from ranker_v4 import (
    RankerV4,
    HistoricalQuality,
    eligible_professionals,
    quality_score,
    DEFAULT_POLICY,
    read_json,
    sha256,
)


BASE = Path(__file__).resolve().parent
DATA = BASE / "data/v4"
EVAL = BASE / "evaluation/v4"

METHODS = [
    "Random",
    "Popularity",
    "Nearest",
    "LightFM",
    "GeoQuality",
    "Hybrid",
]

K_VALUES = (3, 5)


def load_inputs():
    report = read_json(
        EVAL / "preprocessing_report.json"
    )

    for name, expected in report[
        "output_sha256"
    ].items():
        if sha256(BASE / name) != expected:
            raise ValueError(f"Modified file: {name}")

    payload = read_json(
        DATA / "postgresql_export_v4.json"
    )

    categories = {
        row["id"]: row["isActive"]
        for row in payload["categories"]
    }

    professionals = [
        {
            **row,
            "categoryActive": categories.get(
                row["categoryId"], False
            ),
        }
        for row in payload["professionals"]
    ]

    events = pd.DataFrame(
        payload["interactions"]
    )

    events["interaction_date"] = pd.to_datetime(
        events["interaction_date"], utc=True
    )

    return professionals, events


def load_split(name):
    frame = pd.read_csv(
        EVAL / f"{name}_interactions.csv"
    )

    frame["interaction_date"] = pd.to_datetime(
        frame["interaction_date"], utc=True
    )

    return frame


def metrics(ids, target, k):
    top = ids[:k]

    rank = (
        top.index(target) + 1
        if target in top else None
    )

    hit = int(rank is not None)

    return {
        "precision": hit / k,
        "recall": float(hit),
        "ndcg": (
            1 / np.log2(rank + 1)
            if rank else 0.0
        ),
        "mrr": 1 / rank if rank else 0.0,
    }


def stable_seed(event_id, repetition):
    value = (
        f"42:{event_id}:{repetition}"
    ).encode()

    return int.from_bytes(
        hashlib.sha256(value).digest()[:8],
        "little",
    )


def make_contexts(
    split,
    history,
    professionals,
    quality,
    ranker,
):
    popularity = history.groupby(
        "professional_id"
    )["weight"].sum().to_dict()

    seen = {
        int(client_id): set(
            group["professional_id"].astype(int)
        )
        for client_id, group in history.groupby(
            "client_id"
        )
    }

    contexts = []

    located = split.dropna(
        subset=[
            "service_latitude",
            "service_longitude",
        ]
    )

    for event in located.itertuples(index=False):
        client_id = int(event.client_id)
        target = int(event.professional_id)

        candidates = eligible_professionals(
            professionals,
            int(event.category_id),
            float(event.service_latitude),
            float(event.service_longitude),
            15.0,
            event.interaction_date,
        )

        for row in candidates:
            row["avg_rating"] = quality.rating(
                row["id"],
                event.interaction_date,
            )

        known_client = client_id in ranker.users
        known_item = target in ranker.items

        segment = (
            ("warm" if known_client else "cold")
            + "_"
            + ("warm" if known_item else "cold")
        )

        contexts.append({
            "event_id": event.interaction_id,
            "client_id": client_id,
            "target": target,
            "candidates": candidates,
            "segment": segment,
            "discovery": (
                target not in seen.get(
                    client_id, set()
                )
            ),
            "seen": seen.get(client_id, set()),
            "popularity": popularity,
        })

    return contexts


def ranked_ids(
    context,
    candidates,
    ranker,
    policy,
):
    ids = [row["id"] for row in candidates]

    distance = {
        row["id"]: row["distance_km"]
        for row in candidates
    }

    nearest = sorted(
        ids,
        key=lambda item: (
            distance[item], item
        ),
    )

    popularity = sorted(
        ids,
        key=lambda item: (
            -context["popularity"].get(item, 0),
            item,
        ),
    )

    raw = ranker.raw_scores(
        context["client_id"],
        candidates,
    )

    ml = sorted(
        [
            (item, float(score))
            for item, score in zip(ids, raw)
            if np.isfinite(score)
        ],
        key=lambda pair: (
            -pair[1], pair[0]
        ),
    )

    geo_quality = sorted(
        candidates,
        key=lambda row: (
            -(
                policy["cold_geo_weight"]
                * np.exp(
                    -row["distance_km"]
                    / policy["cold_tau_km"]
                )
                + (
                    1 - policy["cold_geo_weight"]
                )
                * quality_score(
                    row.get("avg_rating")
                )
            ),
            row["distance_km"],
            row["id"],
        ),
    )

    hybrid, mode = ranker.score_candidates(
        context["client_id"],
        candidates,
        policy,
    )

    return {
        "Popularity": popularity,
        "Nearest": nearest,
        "LightFM": [item for item, _ in ml],
        "GeoQuality": [
            row["id"] for row in geo_quality
        ],
        "Hybrid": [
            row["professional_id"]
            for row in hybrid
        ],
    }, mode


def evaluate(contexts, ranker, policy):
    details = []

    for context in contexts:
        scenarios = [
            (
                "general",
                context["candidates"],
            )
        ]

        if context["discovery"]:
            scenarios.append((
                "discovery",
                [
                    row
                    for row in context["candidates"]
                    if row["id"] not in context["seen"]
                ],
            ))

        for scenario, candidates in scenarios:
            target = context["target"]

            ids = [
                row["id"] for row in candidates
            ]

            distances = {
                row["id"]: row["distance_km"]
                for row in candidates
            }

            rankings, mode = ranked_ids(
                context,
                candidates,
                ranker,
                policy,
            )

            random_rankings = []

            for repetition in range(10):
                rng = np.random.default_rng(
                    stable_seed(
                        context["event_id"],
                        repetition,
                    )
                )

                random_rankings.append(
                    rng.permutation(ids).tolist()
                )

            for method in METHODS:
                repetitions = (
                    random_rankings
                    if method == "Random"
                    else [rankings[method]]
                )

                for k in K_VALUES:
                    values = [
                        metrics(ranking, target, k)
                        for ranking in repetitions
                    ]

                    row = {
                        "event_id": context["event_id"],
                        "client_id": context["client_id"],
                        "scenario": scenario,
                        "segment": context["segment"],
                        "method": method,
                        "k": k,
                        "candidate_count": len(ids),
                        "target_eligible": target in ids,
                        "hybrid_mode": mode,
                    }

                    for metric in (
                        "precision",
                        "recall",
                        "ndcg",
                        "mrr",
                    ):
                        row[metric] = float(
                            np.mean([
                                value[metric]
                                for value in values
                            ])
                        )

                    top_distances = [
                        distances[item]
                        for ranking in repetitions
                        for item in ranking[:k]
                    ]

                    row["mean_distance_km"] = (
                        float(np.mean(top_distances))
                        if top_distances
                        else np.nan
                    )

                    details.append(row)

    return pd.DataFrame(details)


def summarize(details):
    return (
        details.groupby(
            ["scenario", "method", "k"],
            as_index=False,
        )
        .agg(
            events=("event_id", "count"),
            precision=("precision", "mean"),
            recall=("recall", "mean"),
            ndcg=("ndcg", "mean"),
            mrr=("mrr", "mean"),
            mean_distance_km=(
                "mean_distance_km", "mean"
            ),
            target_coverage=(
                "target_eligible", "mean"
            ),
        )
        .sort_values(
            ["scenario", "k", "ndcg"],
            ascending=[True, True, False],
        )
    )


def tune(contexts, ranker):
    # Compact validation-only grid.
    # Includes the transferred V3 policy.

    leaderboard = []

    for ml_weight in (0.0, 0.1, 0.2, 0.3):
        for quality_weight in (0.1, 0.2, 0.3):
            geo_weight = round(
                1 - ml_weight - quality_weight, 10
            )

            for tau in (10.0, 15.0, 20.0):
                policy = {
                    **DEFAULT_POLICY,
                    "ml_weight": ml_weight,
                    "geo_weight": geo_weight,
                    "quality_weight": quality_weight,
                    "geo_tau_km": tau,
                }

                ndcg = []
                recall = []

                for context in contexts:
                    ranked, _ = ranker.score_candidates(
                        context["client_id"],
                        context["candidates"],
                        policy,
                    )

                    ids = [
                        row["professional_id"]
                        for row in ranked
                    ]

                    result = metrics(
                        ids, context["target"], 5
                    )

                    ndcg.append(result["ndcg"])
                    recall.append(result["recall"])

                leaderboard.append({
                    **policy,
                    "ndcg_at_5": float(np.mean(ndcg)),
                    "recall_at_5": float(np.mean(recall)),
                })

    board = pd.DataFrame(leaderboard)

    board = board.sort_values(
        [
            "ndcg_at_5",
            "recall_at_5",
            "ml_weight",
            "geo_tau_km",
            "quality_weight",
        ],
        ascending=[
            False, False, True, True, True
        ],
    ).reset_index(drop=True)

    # Preserve a genuine hybrid model for evaluation,
    # while reporting the best unrestricted result.

    genuine = board.loc[
        board["ml_weight"] > 0
    ].iloc[0]

    selected = {
        key: float(genuine[key])
        for key in DEFAULT_POLICY
    }

    return board, selected


def main():
    out = EVAL / "validation"

    if out.exists():
        raise FileExistsError(out)

    professionals, events = load_inputs()

    train = load_split("train")
    validation = load_split("validation")

    # HistoricalQuality can see only Train + Validation.
    # Every query additionally excludes equal/future dates.

    quality = HistoricalQuality(
        events.loc[
            events["interaction_date"]
            < pd.Timestamp(
                "2026-11-01", tz="UTC"
            )
        ]
    )

    ranker = RankerV4()

    contexts = make_contexts(
        validation,
        train,
        professionals,
        quality,
        ranker,
    )

    assert len(contexts) == 1399

    board, selected = tune(
        contexts, ranker
    )

    details = evaluate(
        contexts, ranker, selected
    )

    summary = summarize(details)

    out.mkdir(parents=True, exist_ok=False)

    board.to_csv(
        out / "tuning_leaderboard.csv",
        index=False,
    )

    details.to_csv(
        out / "validation_details.csv",
        index=False,
    )

    summary.to_csv(
        out / "validation_summary.csv",
        index=False,
    )

    report = {
        "version": "V4",
        "selection_split": "validation",
        "selection_metric": "general_ndcg_at_5",
        "configurations_evaluated": len(board),
        "geolocated_validation_events": len(contexts),
        "best_overall": board.iloc[0].to_dict(),
        "selected_genuine_hybrid": selected,
        "selection_rule": (
            "Best validation NDCG@5 among "
            "strictly positive ML weights"
        ),
        "test_evaluated": False,
        "synthetic": True,
    }

    with (
        out / "locked_policy.json"
    ).open("x", encoding="utf-8") as file:
        json.dump(report, file, indent=2)

    print("\n=== BEST CONFIGURATIONS ===")
    print(board.head(10).to_string(index=False))

    print("\n=== VALIDATION TOP 5 ===")
    print(
        summary.loc[
            summary["k"] == 5
        ].to_string(index=False)
    )

    print("\n=== LOCKED POLICY ===")
    print(json.dumps(report, indent=2))

    print("\nV4 VALIDATION COMPLETED")


if __name__ == "__main__":
    main()
