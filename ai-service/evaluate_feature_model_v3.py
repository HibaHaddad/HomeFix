
import json

import numpy as np
import pandas as pd

from build_features_v3 import (
    EVAL,
    VARIANTS,
    sha
)

from feature_ranker import FeatureRanker

from cold_start_ranker import ColdStartRanker


OUT = EVAL / "feature_evaluation"


def metrics(ids, target, distances, k):

    top = list(ids[:k])

    rank = (
        top.index(target) + 1
        if target in top else 0
    )

    return {
        "precision": float(bool(rank)) / k,
        "recall": float(bool(rank)),
        "ndcg": (
            1.0 / np.log2(rank + 1)
            if rank else 0.0
        ),
        "mrr": 1.0 / rank if rank else 0.0,
        "mean_distance_km": (
            float(np.mean([
                distances[pid]
                for pid in top
            ]))
            if top else np.nan
        )
    }


def main():

    if OUT.exists():
        raise FileExistsError(OUT)

    split = json.loads(
        (EVAL / "split_report.json").read_text()
    )

    val_path = EVAL / "validation_interactions.csv"

    assert sha(val_path) == (
        split["output_sha256"][val_path.name]
    )

    validation = pd.read_csv(val_path)

    train = pd.read_csv(
        EVAL / "train_processed.csv"
    )

    assert len(validation) == 1859

    history = train.groupby(
        "client_id"
    ).professional_id.apply(set).to_dict()

    popularity = train.groupby(
        "professional_id"
    ).total_weight.sum().to_dict()

    rankers = {
        name: FeatureRanker(name)
        for name in VARIANTS
    }

    previous = ColdStartRanker()

    service = rankers["M0"].service

    results = []

    for event in validation.itertuples(index=False):

        candidates, metadata = (
            service.get_candidates(
                client_id=event.client_id,
                category_id=event.category_id,
                latitude=float(event.service_latitude),
                longitude=float(event.service_longitude),
                search_radius_km=15.0,
                limit=5,
                as_of=event.interaction_date
            )
        )

        assert not metadata["radius_expanded"]

        assert candidates.distance_km.le(15.0).all()

        assert (
            candidates.distance_km
            <= candidates.service_radius_km
        ).all()

        assert candidates.category_id.eq(
            event.category_id
        ).all()

        seen = history.get(event.client_id, set())

        for mode in ("general", "discovery"):

            if mode == "discovery":

                if event.professional_id in seen:
                    continue

                pool = candidates[
                    ~candidates.professional_id.isin(seen)
                ].copy()

            else:
                pool = candidates.copy()

            distances = dict(zip(
                pool.professional_id,
                pool.distance_km
            ))

            rankings = {
                "Nearest": pool.sort_values(
                    ["distance_km", "professional_id"]
                ).professional_id.tolist(),

                "Popularity": sorted(
                    pool.professional_id,
                    key=lambda pid: (
                        -popularity.get(pid, 0),
                        pid
                    )
                )
            }

            if pool.empty:

                rankings["Stage13"] = []

                for name in VARIANTS:

                    rankings[f"{name}_ML"] = []

                    rankings[f"{name}_Hybrid"] = []

            else:

                old = previous.score_candidates(
                    pool,
                    event.client_id
                )

                rankings["Stage13"] = (
                    old.professional_id.tolist()
                )

                for name, ranker in rankers.items():

                    scored = ranker.score_candidates(
                        pool,
                        event.client_id
                    )

                    rankings[f"{name}_Hybrid"] = (
                        scored.professional_id.tolist()
                    )

                    rankings[f"{name}_ML"] = (
                        scored.dropna(
                            subset=["raw_ml_score"]
                        ).sort_values(
                            [
                                "raw_ml_score",
                                "professional_id"
                            ],
                            ascending=[False, True]
                        ).professional_id.tolist()
                    )

            for method, ids in rankings.items():

                assert len(ids) == len(set(ids))

                assert set(ids).issubset(
                    pool.professional_id
                )

                for k in (3, 5):

                    results.append({
                        "interaction_id": event.interaction_id,
                        "client_id": event.client_id,
                        "mode": mode,
                        "method": method,
                        "k": k,
                        "target_eligible": (
                            event.professional_id
                            in distances
                        ),
                        **metrics(
                            ids,
                            event.professional_id,
                            distances,
                            k
                        )
                    })

    details = pd.DataFrame(results)

    summary = details.groupby(
        ["mode", "method", "k"]
    ).agg(
        events=("ndcg", "size"),
        precision=("precision", "mean"),
        recall=("recall", "mean"),
        ndcg=("ndcg", "mean"),
        mrr=("mrr", "mean"),
        mean_distance_km=("mean_distance_km", "mean"),
        target_coverage=("target_eligible", "mean")
    ).reset_index()

    general = summary[
        summary["mode"].eq("general")
        & summary.k.eq(5)
    ].sort_values(
        ["ndcg", "recall", "method"],
        ascending=[False, False, True]
    )

    assert general.events.eq(1859).all()

    baseline = general[
        general.method.eq("Stage13")
    ].iloc[0]

    feature_methods = general[
        general.method.isin([
            "M1_Hybrid",
            "M2_Hybrid",
            "M3_Hybrid"
        ])
    ]

    best = feature_methods.iloc[0]

    improvement = float(
        best.ndcg - baseline.ndcg
    )

    selected = (
        best.method
        if improvement > 0
        else "Stage13"
    )

    OUT.mkdir(parents=True, exist_ok=False)

    details.to_csv(
        OUT / "validation_details.csv",
        index=False
    )

    summary.to_csv(
        OUT / "validation_summary.csv",
        index=False
    )

    report = {
        "stage": "14",
        "selection_split": "validation",
        "selection_metric": "general_ndcg_at_5",
        "best_feature_method": str(best.method),
        "best_feature_ndcg": float(best.ndcg),
        "stage13_ndcg": float(baseline.ndcg),
        "ndcg_difference": improvement,
        "provisional_selected_method": str(selected),
        "validation_events": len(validation),
        "test_evaluated": False,
        "synthetic_data": True,
        "cold_start_benchmark_completed": False,
        "artifact_sha256": {
            p.name: sha(p)
            for p in OUT.iterdir()
            if p.is_file()
        }
    }

    (OUT / "evaluation_report.json").write_text(
        json.dumps(report, indent=2)
    )

    print("\n========== GENERAL TOP 5 ==========")

    print(
        general.round(6).to_string(index=False)
    )

    print("\n========== DISCOVERY TOP 5 ==========")

    print(
        summary[
            summary["mode"].eq("discovery")
            & summary.k.eq(5)
        ].sort_values(
            "ndcg",
            ascending=False
        ).round(6).to_string(index=False)
    )

    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()

