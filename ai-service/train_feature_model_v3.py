
import json
import pickle
import time

import numpy as np

from scipy.sparse import load_npz

from lightfm import LightFM

from build_features_v3 import (
    BASE,
    OUT,
    VARIANTS,
    sha
)


def main():

    config = json.loads(
        (
            BASE
            / "models/v3/development/tuned"
            / "model_config.json"
        ).read_text()
    )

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

    for name in VARIANTS:

        folder = OUT / name

        destination = folder / "model.pkl"

        if destination.exists():
            raise FileExistsError(destination)

        report = json.loads(
            (folder / "feature_report.json").read_text()
        )

        for filename, digest in (
            report["artifact_sha256"].items()
        ):

            assert sha(folder / filename) == digest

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

        assert np.array_equal(
            interactions.row,
            weights.row
        )

        assert np.array_equal(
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

            assert np.isfinite(array).all()

        item_ids = np.arange(
            interactions.shape[1],
            dtype=np.int32
        )

        predictions = model.predict(
            0,
            item_ids,
            user_features=user_features,
            item_features=item_features,
            num_threads=1
        )

        assert np.isfinite(predictions).all()

        with destination.open("xb") as file:
            pickle.dump(model, file)

        with destination.open("rb") as file:
            restored = pickle.load(file)

        np.testing.assert_array_equal(
            predictions,
            restored.predict(
                0,
                item_ids,
                user_features=user_features,
                item_features=item_features,
                num_threads=1
            )
        )

        training_report = {
            "variant": name,
            "hyperparameters": params,
            "epochs": config["epochs"],
            "num_threads": 1,
            "duration_seconds": duration,
            "user_embeddings_shape": list(
                model.user_embeddings.shape
            ),
            "item_embeddings_shape": list(
                model.item_embeddings.shape
            ),
            "training_pairs": interactions.nnz,
            "weight_sum": float(weights.data.sum()),
            "source_split": "train",
            "validation_used_for_training": False,
            "test_used_for_training": False,
            "model_sha256": sha(destination),
            "saved_model_verified": True
        }

        (
            folder / "training_report.json"
        ).write_text(
            json.dumps(training_report, indent=2)
        )

        print(
            f"{name}: training completed "
            f"in {duration:.4f}s"
        )

    print("\nAll feature models trained.")


if __name__ == "__main__":
    main()

