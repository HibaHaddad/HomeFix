"""Retrain V4 on Train + Validation."""

from pathlib import Path
import json
import pickle
import time

import numpy as np
import pandas as pd

from lightfm import LightFM
from lightfm.data import Dataset
from scipy.sparse import save_npz

from ranker_v4 import read_json, sha256
from preprocess_v4 import aggregate
from evaluate_v4 import load_split


BASE = Path(__file__).resolve().parent
EVAL = BASE / "evaluation/v4"
OUT = BASE / "models/v4/final"


def write_json(path, value):
    with path.open("x", encoding="utf-8") as file:
        json.dump(
            value, file, indent=2,
            allow_nan=False,
        )


def main():
    if OUT.exists():
        raise FileExistsError(OUT)

    lock_path = (
        EVAL / "validation/locked_policy.json"
    )

    lock = read_json(lock_path)

    assert lock["selection_split"] == "validation"
    assert lock["test_evaluated"] is False

    preprocessing = read_json(
        EVAL / "preprocessing_report.json"
    )

    for split in ("train", "validation"):
        path = EVAL / f"{split}_interactions.csv"

        assert sha256(path) == preprocessing[
            "output_sha256"
        ][str(path.relative_to(BASE))]

    train = load_split("train")
    validation = load_split("validation")

    development = pd.concat(
        [train, validation],
        ignore_index=True,
    )

    assert len(development) == 7103
    assert development["interaction_id"].is_unique

    assert development["interaction_date"].max() < (
        pd.Timestamp("2026-11-01", tz="UTC")
    )

    processed = aggregate(development)

    users = sorted(
        int(value)
        for value in processed["client_id"].unique()
    )

    items = sorted(
        int(value)
        for value in processed[
            "professional_id"
        ].unique()
    )

    dataset = Dataset()

    dataset.fit(
        users=users,
        items=items,
    )

    interactions, weights = dataset.build_interactions(
        (
            int(row.client_id),
            int(row.professional_id),
            float(row.total_weight),
        )
        for row in processed.itertuples(index=False)
    )

    assert interactions.nnz == len(processed)
    assert weights.nnz == len(processed)

    assert np.array_equal(
        interactions.row, weights.row
    )

    assert np.array_equal(
        interactions.col, weights.col
    )

    assert np.isclose(
        weights.data.sum(),
        development["weight"].sum(),
    )

    config = read_json(
        BASE / "models/v4/development/model_config.json"
    )

    params = {
        key: config[key]
        for key in (
            "no_components",
            "learning_rate",
            "loss",
            "learning_schedule",
            "user_alpha",
            "item_alpha",
            "max_sampled",
            "random_state",
        )
    }

    model = LightFM(**params)

    started = time.perf_counter()

    model.fit(
        interactions,
        sample_weight=weights,
        epochs=config["epochs"],
        num_threads=1,
        verbose=True,
    )

    seconds = time.perf_counter() - started

    prediction_users = np.repeat(
        np.arange(len(users), dtype=np.int32),
        len(items),
    )

    prediction_items = np.tile(
        np.arange(len(items), dtype=np.int32),
        len(users),
    )

    scores = model.predict(
        prediction_users,
        prediction_items,
        num_threads=1,
    )

    assert np.isfinite(scores).all()

    um, _, im, _ = dataset.mapping()

    mappings = {
        "version": "V4",
        "id_namespace": "postgresql_user_id",
        "client_id_to_index": {
            str(key): int(value)
            for key, value in um.items()
        },
        "professional_id_to_index": {
            str(key): int(value)
            for key, value in im.items()
        },
        "index_to_client_id": {
            str(value): int(key)
            for key, value in um.items()
        },
        "index_to_professional_id": {
            str(value): int(key)
            for key, value in im.items()
        },
    }

    OUT.mkdir(parents=True, exist_ok=False)

    for name, value in (
        ("lightfm_model_v4.pkl", model),
        ("lightfm_dataset_v4.pkl", dataset),
    ):
        with (OUT / name).open("xb") as file:
            pickle.dump(
                value, file,
                protocol=pickle.HIGHEST_PROTOCOL,
            )

    save_npz(
        OUT / "train_interactions.npz",
        interactions,
    )

    save_npz(
        OUT / "train_weights.npz",
        weights,
    )

    write_json(
        OUT / "mappings.json",
        mappings,
    )

    write_json(
        OUT / "model_config.json",
        {
            **config,
            "training_split": "train_plus_validation",
        },
    )

    write_json(
        OUT / "hybrid_policy.json",
        lock["selected_genuine_hybrid"],
    )

    processed.to_csv(
        OUT / "development_processed.csv",
        index=False,
    )

    with (
        OUT / "lightfm_model_v4.pkl"
    ).open("rb") as file:
        restored = pickle.load(file)

    assert np.array_equal(
        scores,
        restored.predict(
            prediction_users,
            prediction_items,
            num_threads=1,
        ),
    )

    report = {
        "version": "V4",
        "status": "final_model_trained",
        "source": "PostgreSQL",
        "synthetic": True,
        "training_split": "train_plus_validation",
        "training_events": len(development),
        "training_clients": len(users),
        "training_professionals": len(items),
        "matrix_shape": list(interactions.shape),
        "matrix_nnz": interactions.nnz,
        "total_weight": float(weights.data.sum()),
        "training_seconds": seconds,
        "predictions_validated": len(scores),
        "serialization_validated": True,
        "test_used_for_training": False,
        "test_used_for_selection": False,
        "locked_policy_sha256": sha256(lock_path),
        "artifact_sha256": {
            path.name: sha256(path)
            for path in sorted(OUT.iterdir())
            if path.is_file()
        },
    }

    write_json(
        OUT / "training_report.json",
        report,
    )

    print(json.dumps(report, indent=2))

    print("\nV4 FINAL MODEL TRAINED")


if __name__ == "__main__":
    main()
