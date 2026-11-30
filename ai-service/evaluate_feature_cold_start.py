
import json

import numpy as np
import pandas as pd

from scipy.sparse import vstack

from lightfm import LightFM

from build_features_v3 import (
    BASE,
    EVAL,
    load_inputs,
    build_variant,
    feature_row,
    user_tokens,
    item_tokens,
    sha
)

from cold_start_ranker import policy_scores

from evaluate_feature_model_v3 import metrics


COLD = EVAL / "cold_start"

OUT = EVAL / "feature_evaluation"


def main():

    destination = OUT / "cold_feature_details.csv"

    if destination.exists():
        raise FileExistsError(destination)

    simulation = json.loads(
        (COLD / "simulation_report.json").read_text()
    )

    context_path = COLD / "simulation_contexts.jsonl"

    assert sha(context_path) == (
        simulation["contexts_sha256"]
    )

    contexts = [
        json.loads(line)
        for line in context_path.read_text().splitlines()
    ]

    assert len(contexts) == 5577

    train, clients, professionals = load_inputs()

    config = json.loads(
        (
            BASE
            / "models/v3/development/tuned"
            / "model_config.json"
        ).read_text()
    )

    hybrid = json.loads(
        (
            EVAL / "stage12_final"
            / "locked_hybrid_config.json"
        ).read_text()
    )

    policy = json.loads(
        (COLD / "cold_policy.json").read_text()
    )

    results = []

    for seed in simulation["seeds"]:

        info = simulation["counts"][str(seed)]

        reduced = train[
            ~train.client_id.isin(info["hidden_users"])
            & ~train.professional_id.isin(
                info["hidden_items"]
            )
        ].copy()

        features = build_variant(
            reduced,
            clients,
            professionals,
            True,
            True
        )

        maps = features["mappings"]

        assert not set(
            info["hidden_users"]
        ).intersection(maps["users"])

        assert not set(
            info["hidden_items"]
        ).intersection(maps["items"])

        model = LightFM(**{
            key: config[key]
            for key in (
                "no_components",
                "learning_rate",
                "user_alpha",
                "item_alpha",
                "loss",
                "learning_schedule",
                "max_sampled",
                "random_state"
            )
        })

        model.fit(
            features["interactions"],
            sample_weight=features["weights"],
            user_features=features["user_features"],
            item_features=features["item_features"],
            epochs=config["epochs"],
            num_threads=1
        )

        for row in contexts:

            if row["seed"] != seed:
                continue

            uid = row["client_id"]

            ids = row["ids"]

            user = feature_row(
                uid,
                user_tokens(clients.loc[uid]),
                maps["user_features"],
                include_identity=uid in maps["users"]
            )

            raw = np.full(len(ids), np.nan)

            vectors = [
                feature_row(
                    pid,
                    item_tokens(
                        professionals.loc[pid]
                    ),
                    maps["item_features"],
                    include_identity=pid in maps["items"]
                )
                for pid in ids
            ]

            valid = [
                i
                for i, vector in enumerate(vectors)
                if vector.nnz > 0
            ]

            if user.nnz and valid:

                raw[valid] = model.predict(
                    0,
                    np.arange(
                        len(valid),
                        dtype=np.int32
                    ),
                    user_features=user,
                    item_features=vstack(
                        [vectors[i] for i in valid],
                        format="csr"
                    ),
                    num_threads=1
                )

                assert np.isfinite(raw[valid]).all()

            previous_raw = np.asarray(
                row["raw"],
                dtype=float
            )

            for method, scores_raw, known in (
                (
                    "Stage13",
                    previous_raw,
                    row["known_client"]
                ),
                (
                    "M3_Features",
                    raw,
                    bool(np.isfinite(raw).any())
                )
            ):

                if ids:

                    _, _, scores, _, _ = policy_scores(
                        scores_raw,
                        row["distance"],
                        row["quality"],
                        known,
                        hybrid,
                        policy
                    )

                    order = sorted(
                        range(len(ids)),
                        key=lambda i: (
                            -scores[i],
                            ids[i]
                        )
                    )

                    ranked = [ids[i] for i in order]

                else:
                    ranked = []

                results.append({
                    "seed": seed,
                    "interaction_id": row["interaction_id"],
                    "segment": row["segment"],
                    "method": method,
                    "ml_score_coverage": (
                        float(np.isfinite(scores_raw).mean())
                        if len(ids) else 0.0
                    ),
                    **metrics(
                        ranked,
                        row["target"],
                        dict(zip(ids, row["distance"])),
                        5
                    )
                })

        print(f"Cold simulation {seed}: completed")

    details = pd.DataFrame(results)

    assert len(details) == 11154

    summary = details.groupby(
        ["method", "segment"]
    ).agg(
        events=("ndcg", "size"),
        ndcg_at_5=("ndcg", "mean"),
        recall_at_5=("recall", "mean"),
        precision_at_5=("precision", "mean"),
        mrr_at_5=("mrr", "mean"),
        ml_score_coverage=("ml_score_coverage", "mean"),
        mean_distance_km=("mean_distance_km", "mean")
    ).reset_index()

    global_summary = details.groupby(
        "method"
    ).agg(
        events=("ndcg", "size"),
        ndcg_at_5=("ndcg", "mean"),
        recall_at_5=("recall", "mean"),
        ml_score_coverage=("ml_score_coverage", "mean")
    ).reset_index()

    details.to_csv(destination, index=False)

    summary.to_csv(
        OUT / "cold_feature_summary.csv",
        index=False
    )

    global_summary.to_csv(
        OUT / "cold_feature_global.csv",
        index=False
    )

    print("\n========== COLD START COMPARISON ==========")

    print(summary.round(6).to_string(index=False))

    print("\n========== GLOBAL COMPARISON ==========")

    print(
        global_summary.round(6).to_string(index=False)
    )


if __name__ == "__main__":
    main()

