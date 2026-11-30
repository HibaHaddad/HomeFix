
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd

from scoring_utils import compute_geo_scores, combine_scores

BASE = Path(__file__).resolve().parent
SOURCE = BASE / "evaluation/v3/scoring_analysis"
OUT = BASE / "evaluation/v3/hybrid_tuning"

TOP_K = 5
TAUS = [3.0, 5.0, 10.0, 15.0, 20.0]


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():
    if OUT.exists():
        raise FileExistsError(OUT)

    report = json.loads(
        (SOURCE / "scoring_analysis_report.json").read_text()
    )

    assert report["analysis_split"] == "validation"
    assert report["test_evaluated"] is False
    assert report["model_trained"] is False

    for filename, expected in report["artifact_sha256"].items():
        assert sha256(SOURCE / filename) == expected

    scores = pd.read_csv(SOURCE / "candidate_scores.csv")
    contexts = pd.read_csv(SOURCE / "scoring_contexts.csv")

    assert len(contexts) == 1859
    assert len(scores) == 9351
    assert contexts["interaction_id"].is_unique

    assert not scores.duplicated(
        ["interaction_id", "professional_id"]
    ).any()

    assert len(scores) == contexts["candidate_count"].sum()

    scores = scores.sort_values(
        ["interaction_id", "professional_id"]
    ).reset_index(drop=True)

    groups = []

    for _, group in scores.groupby(
        "interaction_id", sort=False
    ):
        groups.append(
            (
                group.index.to_numpy(),
                group["is_target"].to_numpy(dtype=bool),
                group["distance_km"].to_numpy(dtype=float)
            )
        )

    total = len(contexts)

    ml = scores["ml_score"].to_numpy(dtype=float)
    quality = scores["quality_score"].to_numpy(dtype=float)
    distances = scores["distance_km"].to_numpy(dtype=float)

    def evaluate(values):
        hits = 0
        ndcg = 0.0
        mrr = 0.0
        mean_distances = []

        for indices, targets, dist in groups:
            order = np.argsort(
                -values[indices],
                kind="stable"
            )[:TOP_K]

            positions = np.flatnonzero(targets[order])

            if len(positions):
                rank = int(positions[0]) + 1
                hits += 1
                ndcg += 1.0 / np.log2(rank + 1)
                mrr += 1.0 / rank

            mean_distances.append(
                float(dist[order].mean())
            )

        return {
            "precision_at_5": hits / (total * TOP_K),
            "recall_at_5": hits / total,
            "ndcg_at_5": ndcg / total,
            "mrr_at_5": mrr / total,
            "mean_top5_distance_km": float(
                np.mean(mean_distances)
            )
        }

    # Reproduce previous reference results.
    nearest = evaluate(-distances)

    lightfm = evaluate(
        scores["raw_ml_score"].to_numpy(dtype=float)
    )

    initial = evaluate(
        scores["hybrid_score"].to_numpy(dtype=float)
    )

    references = {
        "Nearest": nearest,
        "LightFM_EXP020": lightfm,
        "Hybrid_initial": initial
    }

    for name, result in references.items():
        expected = report[
            "exploratory_metrics_all_events"
        ][name]["ndcg_at_5"]

        assert np.isclose(
            result["ndcg_at_5"],
            expected,
            atol=1e-10,
            rtol=0
        ), f"Reference mismatch: {name}"

    print("Reference reproduction: OK")

    rows = []
    experiment = 0

    for tau in TAUS:
        geo = compute_geo_scores(
            distances,
            tau_km=tau
        )

        for a in range(11):
            for b in range(11 - a):
                c = 10 - a - b

                w_ml = a / 10
                w_geo = b / 10
                w_quality = c / 10

                values = combine_scores(
                    ml,
                    geo,
                    quality,
                    ml_weight=w_ml,
                    geo_weight=w_geo,
                    quality_weight=w_quality
                )

                experiment += 1

                rows.append({
                    "experiment_id": f"HYB{experiment:03d}",
                    "ml_weight": w_ml,
                    "geo_weight": w_geo,
                    "quality_weight": w_quality,
                    "geo_tau_km": tau,
                    **evaluate(values)
                })

        print(f"Tau {tau}: completed")

    leaderboard = pd.DataFrame(rows).sort_values(
        [
            "ndcg_at_5",
            "recall_at_5",
            "mean_top5_distance_km",
            "experiment_id"
        ],
        ascending=[False, False, True, True]
    ).reset_index(drop=True)

    # Keep a genuine three-component hybrid.
    genuine = leaderboard[
        (leaderboard["ml_weight"] > 0)
        & (leaderboard["geo_weight"] > 0)
        & (leaderboard["quality_weight"] > 0)
    ]

    best_overall = leaderboard.iloc[0].to_dict()
    best_hybrid = genuine.iloc[0].to_dict()

    # Cold-start policy remains provisional until stage 13.
    config = {
        "version": "V3",
        "experiment_id": best_hybrid["experiment_id"],
        "lightfm_experiment": "EXP020",
        "ml_weight": float(best_hybrid["ml_weight"]),
        "geo_weight": float(best_hybrid["geo_weight"]),
        "quality_weight": float(
            best_hybrid["quality_weight"]
        ),
        "geo_tau_km": float(best_hybrid["geo_tau_km"]),
        "default_search_radius_km": 15.0,
        "default_top_k": 5,
        "cold_geo_weight": 0.6,
        "cold_quality_weight": 0.4,
        "selection_split": "validation",
        "test_evaluated": False
    }

    tuning_report = {
        "stage": "12.5.4",
        "synthetic_data": True,
        "validation_events": total,
        "experiments": experiment,
        "selection_metric": "ndcg_at_5",
        "references": references,
        "best_overall": best_overall,
        "best_genuine_hybrid": best_hybrid,
        "hybrid_beats_nearest": bool(
            best_hybrid["ndcg_at_5"]
            > nearest["ndcg_at_5"]
        ),
        "model_trained": False,
        "test_evaluated": False,
        "source_sha256": {
            "candidate_scores.csv": sha256(
                SOURCE / "candidate_scores.csv"
            ),
            "scoring_contexts.csv": sha256(
                SOURCE / "scoring_contexts.csv"
            )
        }
    }

    OUT.mkdir(parents=True, exist_ok=False)

    leaderboard.to_csv(
        OUT / "hybrid_leaderboard.csv",
        index=False
    )

    for name, data in [
        ("hybrid_config.json", config),
        ("hybrid_tuning_report.json", tuning_report)
    ]:
        with (OUT / name).open("x") as file:
            json.dump(
                data, file, indent=4, allow_nan=False
            )

    print("\n========== TOP 10 ==========")
    print(
        leaderboard.head(10).round(6).to_string(index=False)
    )

    print("\n========== SELECTED HYBRID ==========")
    print(json.dumps(config, indent=4))

    print("\nBest genuine hybrid NDCG:",
          best_hybrid["ndcg_at_5"])

    print("Nearest NDCG:", nearest["ndcg_at_5"])

    print("\nHybrid tuning completed successfully.")


if __name__ == "__main__":
    main()

