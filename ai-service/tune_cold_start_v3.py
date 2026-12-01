
import json
import itertools

import numpy as np
import pandas as pd

from cold_start_ranker import (
    BASE,
    OUT,
    policy_scores
)

from prepare_cold_start_v3 import sha


BASELINE = {
    "cold_geo_weight": 0.6,
    "cold_tau_km": 20.0,
    "unknown_ml_score": 0.5,
    "mixed_strategy": "neutral"
}


def load():

    report = json.loads(
        (OUT / "simulation_report.json").read_text()
    )

    assert report["test_evaluated"] is False

    assert sha(
        OUT / "simulation_contexts.jsonl"
    ) == report["contexts_sha256"]

    rows = [
        json.loads(line)
        for line in (
            OUT / "simulation_contexts.jsonl"
        ).read_text().splitlines()
    ]

    assert len(rows) == report["contexts"] == 5577

    assert len({
        (row["seed"], row["interaction_id"])
        for row in rows
    }) == len(rows)

    config = json.loads(
        (
            BASE
            / "evaluation/v3/stage12_final"
            / "locked_hybrid_config.json"
        ).read_text()
    )

    assert config["experiment_id"] == "HYB283"

    return rows, config


def evaluate(rows, config, policy):

    results = []

    for row in rows:

        raw = np.array(row["raw"], dtype=float)

        if len(raw):

            _, _, scores, _, mode = policy_scores(
                raw,
                row["distance"],
                row["quality"],
                row["known_client"],
                config,
                policy
            )

            order = np.argsort(
                -scores,
                kind="stable"
            )[:5]

        else:

            order = []
            mode = "no_candidates"

        ids = [
            row["ids"][i]
            for i in order
        ]

        rank = (
            ids.index(row["target"]) + 1
            if row["target"] in ids
            else 0
        )

        hit = float(bool(rank))

        results.append({
            "seed": row["seed"],
            "interaction_id": row["interaction_id"],
            "segment": row["segment"],
            "mode": mode,
            "eligible": row["target"] in row["ids"],
            "ndcg": (
                1.0 / np.log2(rank + 1)
                if rank else 0.0
            ),
            "recall": hit,
            "precision": hit / 5,
            "mrr": (
                1.0 / rank
                if rank else 0.0
            ),
            "distance": (
                float(np.mean([
                    row["distance"][i]
                    for i in order
                ]))
                if len(order)
                else np.nan
            )
        })

    return pd.DataFrame(results)


def main():

    for name in (
        "cold_leaderboard.csv",
        "cold_policy.json"
    ):

        if (OUT / name).exists():
            raise FileExistsError(OUT / name)

    rows, config = load()

    cold = [
        row
        for row in rows
        if not row["known_client"]
        or all(v is None for v in row["raw"])
    ]

    mixed = [
        row
        for row in rows
        if row["known_client"]
        and any(v is None for v in row["raw"])
        and any(v is not None for v in row["raw"])
    ]

    assert cold
    assert mixed

    print("Cold contexts:", len(cold))
    print("Mixed contexts:", len(mixed))

    records = []

    def search(contexts, policies, phase):

        best = None
        best_key = None

        for policy in policies:

            details = evaluate(
                contexts,
                config,
                policy
            )

            ndcg = float(details.ndcg.mean())

            recall = float(details.recall.mean())

            key = (ndcg, recall)

            records.append({
                "phase": phase,
                **policy,
                "ndcg_at_5": ndcg,
                "recall_at_5": recall,
                "events": len(details)
            })

            print(
                f"{phase}: "
                f"NDCG={ndcg:.6f}, "
                f"Recall={recall:.6f}"
            )

            if best_key is None or key > best_key:

                best_key = key
                best = dict(policy)

        return best

    # Phase 1: optimize the geographical fallback.

    fallback_policies = (
        {
            **BASELINE,
            "cold_geo_weight": weight / 10,
            "cold_tau_km": tau
        }
        for weight, tau in itertools.product(
            range(11),
            (5.0, 10.0, 15.0, 20.0)
        )
    )

    best_fallback = search(
        cold,
        fallback_policies,
        "fallback"
    )

    # Phase 2: optimize mixed warm/cold contexts.

    mixed_policies = [
        {
            **best_fallback,
            "unknown_ml_score": value
        }
        for value in (
            0.0, 0.25, 0.5, 0.75, 1.0
        )
    ]

    mixed_policies.append({
        **best_fallback,
        "mixed_strategy": "fallback_all"
    })

    best_policy = search(
        mixed,
        mixed_policies,
        "mixed"
    )

    leaderboard = pd.DataFrame(records)

    assert len(leaderboard) == 50

    leaderboard.to_csv(
        OUT / "cold_leaderboard.csv",
        index=False
    )

    best_policy.update({
        "version": "V3",
        "stage": "13",
        "selection_split": "validation",
        "test_evaluated": False,
        "selection_metric": "ndcg_at_5",
        "reference_hybrid": "HYB283"
    })

    with (OUT / "cold_policy.json").open("x") as file:

        json.dump(
            best_policy,
            file,
            indent=4,
            allow_nan=False
        )

    print("\n========== BEST FALLBACK ==========")

    print(
        leaderboard[
            leaderboard["phase"] == "fallback"
        ].sort_values(
            ["ndcg_at_5", "recall_at_5"],
            ascending=False
        ).head(5).to_string(index=False)
    )

    print("\n========== BEST MIXED POLICIES ==========")

    print(
        leaderboard[
            leaderboard["phase"] == "mixed"
        ].sort_values(
            ["ndcg_at_5", "recall_at_5"],
            ascending=False
        ).to_string(index=False)
    )

    print("\n========== SELECTED POLICY ==========")

    print(json.dumps(best_policy, indent=4))

    print("\nCold Start tuning completed successfully.")


if __name__ == "__main__":
    main()

