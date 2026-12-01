
"""
HomeFix V3 - Stage 15
Final model retraining.
"""

import pickle
import time

import numpy as np

from scipy.sparse import load_npz

from lightfm import LightFM

from prepare_final_data_v3 import (
    FINAL_EVAL,
    FINAL_MODELS,
    VARIANTS,
    read_json,
    write_json,
    require,
    sha
)


def main():

    protocol = read_json(
        FINAL_EVAL / "locked_protocol.json"
    )

    config = protocol["configurations"]["lightfm"]

    params = {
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

    reports = {}

    for name in VARIANTS:

        folder = FINAL_MODELS / name

        destination = folder / "model.pkl"

        if destination.exists():

            raise FileExistsError(destination)

        report = read_json(
            folder / "feature_report.json"
        )

        for filename, digest in (
            report["artifact_sha256"].items()
        ):

            require(
                sha(folder / filename) == digest,
                f"Hash mismatch: {filename}"
            )

        interactions = load_npz(
            folder / "interactions.npz"
        ).tocoo()

        weights = load_npz(
            folder / "weights.npz"
        ).tocoo()

        user_features = load_npz(
            folder / "user_features.npz"
        ).tocsr()

        item_features = load_npz(
            folder / "item_features.npz"
        ).tocsr()

        np.testing.assert_array_equal(
            interactions.row,
            weights.row
        )

        np.testing.assert_array_equal(
            interactions.col,
            weights.col
        )

        model = LightFM(**params)

        start = time.perf_counter()

        model.fit(
            interactions,
            sample_weight=weights,
            user_features=user_features,
            item_features=item_features,
            epochs=config["epochs"],
            num_threads=1
        )

        duration = time.perf_counter() - start

        for array in (
            model.user_embeddings,
            model.item_embeddings,
            model.user_biases,
            model.item_biases
        ):

            require(
                np.isfinite(array).all(),
                "Non-finite model parameters"
            )

        users = np.repeat(
            np.arange(
                interactions.shape[0],
                dtype=np.int32
            ),
            interactions.shape[1]
        )

        items = np.tile(
            np.arange(
                interactions.shape[1],
                dtype=np.int32
            ),
            interactions.shape[0]
        )

        scores = model.predict(
            users,
            items,
            user_features=user_features,
            item_features=item_features,
            num_threads=1
        )

        require(
            np.isfinite(scores).all(),
            "Non-finite final predictions"
        )

        with destination.open("xb") as file:

            pickle.dump(model, file)

        with destination.open("rb") as file:

            restored = pickle.load(file)

        restored_scores = restored.predict(
            users,
            items,
            user_features=user_features,
            item_features=item_features,
            num_threads=1
        )

        np.testing.assert_array_equal(
            scores,
            restored_scores
        )

        training_report = {
            "variant": name,
            "hyperparameters": params,
            "epochs": config["epochs"],
            "num_threads": 1,
            "source_split": "train_plus_validation",
            "training_pairs": interactions.nnz,
            "weight_sum": float(weights.data.sum()),
            "duration_seconds": duration,
            "user_embeddings_shape": list(
                model.user_embeddings.shape
            ),
            "item_embeddings_shape": list(
                model.item_embeddings.shape
            ),
            "finite_predictions": len(scores),
            "score_min": float(scores.min()),
            "score_max": float(scores.max()),
            "score_mean": float(scores.mean()),
            "model_sha256": sha(destination),
            "saved_model_verified": True,
            "test_used_for_training": False,
            "hyperparameters_changed": False
        }

        write_json(
            folder / "training_report.json",
            training_report
        )

        reports[name] = training_report

        print(
            f"{name}: trained in {duration:.4f}s"
        )

    write_json(
        FINAL_MODELS / "training_report.json",
        reports
    )

    print("\nAll final models trained successfully.")


if __name__ == "__main__":
    main()

