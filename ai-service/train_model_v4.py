"""Train PostgreSQL-based collaborative LightFM V4."""

from pathlib import Path
import hashlib
import json
import pickle
import time

import numpy as np
import pandas as pd

from scipy.sparse import save_npz
from lightfm import LightFM
from lightfm.data import Dataset


BASE = Path(__file__).resolve().parent
EVAL = BASE / "evaluation" / "v4"
OUT = BASE / "models" / "v4" / "development"

CONFIG_PATH = (
    BASE / "models" / "v3" / "development"
    / "tuned" / "model_config.json"
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, value):
    with path.open("x", encoding="utf-8") as file:
        json.dump(
            value,
            file,
            indent=2,
            allow_nan=False,
        )


def main():
    require(
        not OUT.exists(),
        f"Output directory already exists: {OUT}",
    )

    preprocessing = read_json(
        EVAL / "preprocessing_report.json"
    )

    require(
        preprocessing["status"]
        == "preprocessing_validated",
        "Preprocessing not validated",
    )

    train_path = EVAL / "train_processed.csv"

    relative = str(train_path.relative_to(BASE))

    require(
        sha256(train_path)
        == preprocessing["output_sha256"][relative],
        "Train data modified",
    )

    train = pd.read_csv(train_path)

    require(
        len(train)
        == preprocessing["train_aggregated_pairs"],
        "Unexpected pair count",
    )

    require(
        not train.duplicated(
            ["client_id", "professional_id"]
        ).any(),
        "Duplicate pairs",
    )

    require(
        np.isfinite(train["total_weight"]).all(),
        "Non-finite weights",
    )

    require(
        (train["total_weight"] > 0).all(),
        "Non-positive training weights",
    )

    config = read_json(CONFIG_PATH)

    params = {
        "no_components": int(config["no_components"]),
        "learning_rate": float(config["learning_rate"]),
        "loss": config["loss"],
        "learning_schedule": config["learning_schedule"],
        "user_alpha": float(config["user_alpha"]),
        "item_alpha": float(config["item_alpha"]),
        "max_sampled": int(config["max_sampled"]),
        "random_state": int(config["random_state"]),
    }

    epochs = int(config["epochs"])

    require(params["loss"] == "warp", "Unexpected loss")
    require(epochs > 0, "Invalid epochs")

    # ========================================
    # 1. TRAIN-ONLY ID MAPPINGS
    # ========================================

    user_ids = sorted(
        int(value)
        for value in train["client_id"].unique()
    )

    item_ids = sorted(
        int(value)
        for value in train["professional_id"].unique()
    )

    dataset = Dataset(
        user_identity_features=True,
        item_identity_features=True,
    )

    dataset.fit(
        users=user_ids,
        items=item_ids,
    )

    interactions, weights = dataset.build_interactions(
        (
            int(row.client_id),
            int(row.professional_id),
            float(row.total_weight),
        )
        for row in train.itertuples(index=False)
    )

    interactions = interactions.tocoo()
    weights = weights.tocoo()

    require(
        interactions.shape == (
            len(user_ids),
            len(item_ids),
        ),
        "Invalid matrix shape",
    )

    require(
        interactions.nnz == len(train),
        "Invalid interaction count",
    )

    require(
        weights.nnz == interactions.nnz,
        "Invalid weight count",
    )

    require(
        np.array_equal(
            interactions.row,
            weights.row,
        )
        and np.array_equal(
            interactions.col,
            weights.col,
        ),
        "Misaligned sparse matrices",
    )

    require(
        np.isclose(
            weights.data.sum(dtype=np.float64),
            train["total_weight"].sum(),
        ),
        "Matrix weight mismatch",
    )

    user_mapping, _, item_mapping, _ = dataset.mapping()

    mappings = {
        "version": "V4",
        "id_namespace": "postgresql_user_id",
        "client_id_to_index": {
            str(key): int(value)
            for key, value in user_mapping.items()
        },
        "professional_id_to_index": {
            str(key): int(value)
            for key, value in item_mapping.items()
        },
        "index_to_client_id": {
            str(value): int(key)
            for key, value in user_mapping.items()
        },
        "index_to_professional_id": {
            str(value): int(key)
            for key, value in item_mapping.items()
        },
    }

    print("\n=== V4 TRAINING MATRIX ===")
    print("Users:", len(user_ids))
    print("Items:", len(item_ids))
    print("Shape:", interactions.shape)
    print("Non-zero pairs:", interactions.nnz)
    print("Total weight:", weights.data.sum())

    # ========================================
    # 2. TRAIN LIGHTFM
    # ========================================

    model = LightFM(**params)

    started = time.perf_counter()

    model.fit(
        interactions,
        sample_weight=weights,
        epochs=epochs,
        num_threads=1,
        verbose=True,
    )

    training_seconds = time.perf_counter() - started

    # ========================================
    # 3. VALIDATE MODEL PARAMETERS
    # ========================================

    for name in [
        "user_embeddings",
        "item_embeddings",
        "user_biases",
        "item_biases",
    ]:
        values = getattr(model, name)

        require(
            np.isfinite(values).all(),
            f"Non-finite model parameters: {name}",
        )

    require(
        model.user_embeddings.shape
        == (len(user_ids), params["no_components"]),
        "Invalid user embeddings shape",
    )

    require(
        model.item_embeddings.shape
        == (len(item_ids), params["no_components"]),
        "Invalid item embeddings shape",
    )

    # Predict every known user-item pair.

    prediction_users = np.repeat(
        np.arange(len(user_ids), dtype=np.int32),
        len(item_ids),
    )

    prediction_items = np.tile(
        np.arange(len(item_ids), dtype=np.int32),
        len(user_ids),
    )

    predictions = model.predict(
        prediction_users,
        prediction_items,
        num_threads=1,
    )

    require(
        np.isfinite(predictions).all(),
        "Non-finite predictions",
    )

    # ========================================
    # 4. SAVE MODEL AND ARTIFACTS
    # ========================================

    OUT.mkdir(parents=True, exist_ok=False)

    model_path = OUT / "lightfm_model_v4.pkl"
    dataset_path = OUT / "lightfm_dataset_v4.pkl"

    with model_path.open("xb") as file:
        pickle.dump(
            model,
            file,
            protocol=pickle.HIGHEST_PROTOCOL,
        )

    with dataset_path.open("xb") as file:
        pickle.dump(
            dataset,
            file,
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
            **params,
            "epochs": epochs,
            "num_threads": 1,
            "source_experiment": "V3_EXP020",
            "training_split": "train",
        },
    )

    # ========================================
    # 5. CHECK SERIALIZATION
    # ========================================

    with model_path.open("rb") as file:
        restored = pickle.load(file)

    restored_predictions = restored.predict(
        prediction_users,
        prediction_items,
        num_threads=1,
    )

    require(
        np.array_equal(
            predictions,
            restored_predictions,
        ),
        "Reloaded model predictions differ",
    )

    # ========================================
    # 6. TRAINING REPORT
    # ========================================

    artifacts = sorted(
        path for path in OUT.iterdir()
        if path.is_file()
    )

    report = {
        "stage": "17.4",
        "version": "V4",
        "status": "development_model_trained",
        "synthetic": True,
        "source": "PostgreSQL",
        "training_split": "train",
        "id_namespace": "postgresql_user_id",
        "training_events": preprocessing["train"]["events"],
        "training_clients": len(user_ids),
        "training_professionals": len(item_ids),
        "matrix_shape": list(interactions.shape),
        "matrix_nnz": int(interactions.nnz),
        "matrix_density": (
            interactions.nnz
            / (len(user_ids) * len(item_ids))
        ),
        "total_weight": float(weights.data.sum()),
        "model_parameters": params,
        "epochs": epochs,
        "training_seconds": training_seconds,
        "predictions_validated": len(predictions),
        "serialization_validated": True,
        "validation_used_for_training": False,
        "test_used_for_training": False,
        "test_evaluated": False,
        "train_sha256": sha256(train_path),
        "artifact_sha256": {
            path.name: sha256(path)
            for path in artifacts
        },
    }

    write_json(
        OUT / "training_report.json",
        report,
    )

    print("\n=== V4 TRAINING REPORT ===")
    print(json.dumps(report, indent=2))

    print("\nV4 LIGHTFM DEVELOPMENT MODEL TRAINED")


if __name__ == "__main__":
    main()
