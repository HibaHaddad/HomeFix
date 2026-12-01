
"""
HomeFix V3 - Stage 14
User and item feature engineering.
"""

import json
import hashlib
import pickle

from pathlib import Path

import numpy as np
import pandas as pd

from scipy.sparse import csr_matrix, save_npz
from lightfm.data import Dataset


BASE = Path(__file__).resolve().parent

DATA = BASE / "data/v3"

EVAL = BASE / "evaluation/v3"

OUT = BASE / "models/v3/development/features"

VARIANTS = {
    "M0": (False, False),
    "M1": (True, False),
    "M2": (False, True),
    "M3": (True, True)
}


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def bucket(value, boundaries):

    value = float(value)

    if not np.isfinite(value):
        raise ValueError("Non-finite feature")

    return str(
        np.searchsorted(
            boundaries,
            value,
            side="right"
        )
    )


def user_tokens(row):

    preferences = sorted({
        str(row["preferred_category_1"]),
        str(row["preferred_category_2"])
    })

    return [
        f"user_city:{row['city']}",
        *[
            f"user_preference:{category}"
            for category in preferences
        ]
    ]


def item_tokens(row):

    return [
        f"item_city:{row['city']}",
        f"item_category:{row['category_id']}",
        "item_experience:" + bucket(
            row["experience_years"],
            [3, 7, 12]
        ),
        "item_price:" + bucket(
            row["hourly_rate"],
            [25, 35, 45]
        ),
        "item_radius:" + bucket(
            row["service_radius_km"],
            [10, 15, 20, 30]
        ),
        "item_rating:" + bucket(
            row["avg_rating"],
            [4.0, 4.5]
        )
    ]


def load_inputs():

    train_path = EVAL / "train_processed.csv"

    report = json.loads(
        (EVAL / "preprocess_report.json").read_text()
    )

    assert sha(train_path) == report["processed_sha256"]

    train = pd.read_csv(train_path)

    clients = pd.read_csv(
        DATA / "clients_v3.csv"
    ).set_index("client_id", verify_integrity=True)

    professionals = pd.read_csv(
        DATA / "professionals_v3.csv"
    ).set_index(
        "professional_id",
        verify_integrity=True
    )

    assert len(train) == 3648

    assert train.total_weight.gt(0).all()

    assert not train.duplicated(
        ["client_id", "professional_id"]
    ).any()

    assert set(train.client_id).issubset(
        clients.index
    )

    assert set(train.professional_id).issubset(
        professionals.index
    )

    return train, clients, professionals


def feature_row(
    entity_id,
    tokens,
    feature_mapping,
    include_identity=True
):

    names = set(tokens)

    if include_identity:
        names.add(entity_id)

    indices = sorted({
        feature_mapping[name]
        for name in names
        if name in feature_mapping
    })

    if not indices:

        return csr_matrix(
            (1, len(feature_mapping)),
            dtype=np.float32
        )

    values = np.full(
        len(indices),
        1.0 / len(indices),
        dtype=np.float32
    )

    return csr_matrix(
        (
            values,
            (
                np.zeros(
                    len(indices),
                    dtype=np.int32
                ),
                indices
            )
        ),
        shape=(1, len(feature_mapping)),
        dtype=np.float32
    )


def build_variant(
    train,
    clients,
    professionals,
    use_user_features,
    use_item_features
):

    users = sorted(train.client_id.unique())

    items = sorted(train.professional_id.unique())

    user_profiles = {
        uid: (
            user_tokens(clients.loc[uid])
            if use_user_features else []
        )
        for uid in users
    }

    item_profiles = {
        pid: (
            item_tokens(professionals.loc[pid])
            if use_item_features else []
        )
        for pid in items
    }

    user_vocabulary = sorted({
        token
        for tokens in user_profiles.values()
        for token in tokens
    })

    item_vocabulary = sorted({
        token
        for tokens in item_profiles.values()
        for token in tokens
    })

    dataset = Dataset(
        user_identity_features=True,
        item_identity_features=True
    )

    dataset.fit(
        users,
        items,
        user_features=user_vocabulary,
        item_features=item_vocabulary
    )

    interactions, weights = (
        dataset.build_interactions(
            train[
                [
                    "client_id",
                    "professional_id",
                    "total_weight"
                ]
            ].itertuples(index=False, name=None)
        )
    )

    user_features = dataset.build_user_features(
        user_profiles.items(),
        normalize=True
    )

    item_features = dataset.build_item_features(
        item_profiles.items(),
        normalize=True
    )

    um, ufm, im, ifm = dataset.mapping()

    assert interactions.shape == (
        len(users),
        len(items)
    )

    assert interactions.nnz == len(train)

    assert np.array_equal(
        interactions.row,
        weights.row
    )

    assert np.array_equal(
        interactions.col,
        weights.col
    )

    np.testing.assert_allclose(
        np.asarray(
            user_features.sum(axis=1)
        ).ravel(),
        1.0,
        atol=1e-6
    )

    np.testing.assert_allclose(
        np.asarray(
            item_features.sum(axis=1)
        ).ravel(),
        1.0,
        atol=1e-6
    )

    return {
        "dataset": dataset,
        "interactions": interactions,
        "weights": weights,
        "user_features": user_features,
        "item_features": item_features,
        "mappings": {
            "users": um,
            "items": im,
            "user_features": ufm,
            "item_features": ifm
        }
    }


def main():

    if OUT.exists():
        raise FileExistsError(OUT)

    train, clients, professionals = load_inputs()

    OUT.mkdir(parents=True, exist_ok=False)

    reports = {}

    for name, flags in VARIANTS.items():

        result = build_variant(
            train,
            clients,
            professionals,
            *flags
        )

        folder = OUT / name

        folder.mkdir()

        for key in (
            "interactions",
            "weights",
            "user_features",
            "item_features"
        ):

            save_npz(
                folder / f"{key}.npz",
                result[key]
            )

        with (folder / "dataset.pkl").open("xb") as file:

            pickle.dump(
                result["dataset"],
                file
            )

        (folder / "mappings.json").write_text(
            json.dumps(
                result["mappings"],
                indent=2
            )
        )

        report = {
            "variant": name,
            "use_user_features": flags[0],
            "use_item_features": flags[1],
            "interaction_shape": list(
                result["interactions"].shape
            ),
            "interaction_nnz": (
                result["interactions"].nnz
            ),
            "user_feature_shape": list(
                result["user_features"].shape
            ),
            "item_feature_shape": list(
                result["item_features"].shape
            ),
            "source_split": "train",
            "feature_vocabulary_source": "train",
            "test_used_for_training": False,
            "validation_used_for_training": False,
            "artifact_sha256": {
                p.name: sha(p)
                for p in folder.iterdir()
                if p.is_file()
            }
        }

        (folder / "feature_report.json").write_text(
            json.dumps(report, indent=2)
        )

        reports[name] = report

        print(
            name,
            "User features:",
            result["user_features"].shape,
            "Item features:",
            result["item_features"].shape
        )

    (OUT / "build_report.json").write_text(
        json.dumps(reports, indent=2)
    )

    print("\nFeature engineering completed.")


if __name__ == "__main__":
    main()

