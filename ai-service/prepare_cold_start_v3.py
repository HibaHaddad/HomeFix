
import json
import hashlib

from pathlib import Path

import numpy as np
import pandas as pd

from lightfm import LightFM
from lightfm.data import Dataset
from candidate_service import CandidateService


BASE = Path(__file__).resolve().parent

EVAL = BASE / "evaluation/v3"

OUT = EVAL / "cold_start"

SEEDS = (42, 43, 44)

HOLDOUT_RATIO = 0.20


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def main():

    if OUT.exists():
        raise FileExistsError(OUT)

    split = json.loads(
        (EVAL / "split_report.json").read_text()
    )

    for name in (
        "train_interactions.csv",
        "validation_interactions.csv"
    ):

        if sha(EVAL / name) != split["output_sha256"][name]:
            raise ValueError("Split hash mismatch")

    train = pd.read_csv(
        EVAL / "train_interactions.csv"
    )

    val = pd.read_csv(
        EVAL / "validation_interactions.csv"
    )

    assert len(train) == 5579
    assert len(val) == 1859

    assert train["weight"].gt(0).all()
    assert val["weight"].gt(0).all()

    assert pd.to_datetime(
        train.interaction_date
    ).max() < pd.to_datetime(
        val.interaction_date
    ).min()

    config = json.loads(
        (
            BASE
            / "models/v3/development/tuned/model_config.json"
        ).read_text()
    )

    service = CandidateService()

    users = sorted(train.client_id.unique())
    items = sorted(train.professional_id.unique())

    OUT.mkdir(parents=True, exist_ok=False)

    dest = OUT / "simulation_contexts.jsonl"

    counts = {}

    with dest.open("x") as file:

        for seed in SEEDS:

            print(f"\n========== SIMULATION {seed} ==========")

            rng = np.random.default_rng(seed)

            hidden_users = set(
                rng.choice(
                    users,
                    size=round(HOLDOUT_RATIO * len(users)),
                    replace=False
                )
            )

            hidden_items = set(
                rng.choice(
                    items,
                    size=round(HOLDOUT_RATIO * len(items)),
                    replace=False
                )
            )

            reduced = train[
                ~train.client_id.isin(hidden_users)
                & ~train.professional_id.isin(hidden_items)
            ].copy()

            pairs = reduced.groupby(
                ["client_id", "professional_id"],
                as_index=False
            ).weight.sum()

            dataset = Dataset()

            dataset.fit(
                sorted(pairs.client_id.unique()),
                sorted(pairs.professional_id.unique())
            )

            user_mapping, _, item_mapping, _ = (
                dataset.mapping()
            )

            assert not hidden_users.intersection(
                user_mapping
            )

            assert not hidden_items.intersection(
                item_mapping
            )

            interactions, weights = (
                dataset.build_interactions(
                    pairs.itertuples(
                        index=False,
                        name=None
                    )
                )
            )

            model = LightFM(
                **{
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
                }
            )

            model.fit(
                interactions,
                sample_weight=weights,
                epochs=config["epochs"],
                num_threads=1
            )

            counts[str(seed)] = {
                "train_events": len(reduced),
                "users": len(user_mapping),
                "items": len(item_mapping),
                "hidden_users": sorted(hidden_users),
                "hidden_items": sorted(hidden_items),
                "segments": {}
            }

            print("Hidden clients:", len(hidden_users))
            print("Hidden professionals:", len(hidden_items))
            print("Remaining train events:", len(reduced))
            print("Experimental model trained.")

            for event in val.itertuples(index=False):

                candidates, metadata = (
                    service.get_candidates(
                        client_id=event.client_id,
                        category_id=event.category_id,
                        latitude=float(
                            event.service_latitude
                        ),
                        longitude=float(
                            event.service_longitude
                        ),
                        search_radius_km=15.0,
                        limit=5,
                        as_of=event.interaction_date
                    )
                )

                assert not metadata["radius_expanded"]

                candidates = candidates.sort_values(
                    "professional_id"
                )

                ids = candidates.professional_id.tolist()

                known_client = (
                    event.client_id in user_mapping
                )

                positions = [
                    j
                    for j, pid in enumerate(ids)
                    if known_client and pid in item_mapping
                ]

                raw = [None] * len(ids)

                if positions:

                    predictions = model.predict(
                        np.full(
                            len(positions),
                            user_mapping[event.client_id],
                            dtype=np.int32
                        ),
                        np.array(
                            [
                                item_mapping[ids[j]]
                                for j in positions
                            ],
                            dtype=np.int32
                        ),
                        num_threads=1
                    )

                    assert np.isfinite(predictions).all()

                    for j, score in zip(
                        positions, predictions
                    ):
                        raw[j] = float(score)

                segment = (
                    ("warm" if known_client else "cold")
                    + "_"
                    + (
                        "warm"
                        if event.professional_id in item_mapping
                        else "cold"
                    )
                )

                segments = counts[str(seed)]["segments"]

                segments[segment] = (
                    segments.get(segment, 0) + 1
                )

                record = {
                    "seed": seed,
                    "interaction_id": event.interaction_id,
                    "client_id": event.client_id,
                    "segment": segment,
                    "known_client": known_client,
                    "target": event.professional_id,
                    "ids": ids,
                    "raw": raw,
                    "distance": (
                        candidates.distance_km.tolist()
                    ),
                    "quality": (
                        candidates.avg_rating / 5.0
                    ).tolist()
                }

                file.write(
                    json.dumps(
                        record,
                        allow_nan=False
                    ) + "\n"
                )

            print(
                "Simulation completed:",
                counts[str(seed)]["segments"]
            )

    report = {
        "stage": "13.1",
        "seeds": SEEDS,
        "holdout_ratio": HOLDOUT_RATIO,
        "contexts": len(SEEDS) * len(val),
        "counts": counts,
        "contexts_sha256": sha(dest),
        "test_evaluated": False,
        "source_split": "train",
        "evaluation_split": "validation",
        "synthetic_data": True
    }

    (OUT / "simulation_report.json").write_text(
        json.dumps(report, indent=2)
    )

    print("\nCold Start simulations completed successfully.")


if __name__ == "__main__":
    main()

