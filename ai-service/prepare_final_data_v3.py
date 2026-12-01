
"""
HomeFix V3 - Stage 15
Final training data preparation.
"""

import json
import pickle

from pathlib import Path

import numpy as np
import pandas as pd

from scipy.sparse import save_npz

from build_features_v3 import (
    build_variant,
    VARIANTS,
    sha
)


BASE = Path(__file__).resolve().parent

DATA = BASE / "data/v3"

EVAL = BASE / "evaluation/v3"

FINAL_EVAL = EVAL / "final"

FINAL_MODELS = BASE / "models/v3/final"

CONFIG_PATHS = {
    "lightfm": (
        BASE / "models/v3/development/tuned"
        / "model_config.json"
    ),
    "hybrid": (
        EVAL / "stage12_final"
        / "locked_hybrid_config.json"
    ),
    "cold": (
        EVAL / "cold_start/cold_policy.json"
    ),
    "selection": (
        EVAL / "feature_evaluation"
        / "locked_feature_selection.json"
    )
}


def require(condition, message):

    if not condition:
        raise ValueError(message)


def read_json(path):

    return json.loads(path.read_text(encoding="utf-8"))


def write_json(path, data):

    with path.open("x", encoding="utf-8") as file:

        json.dump(
            data,
            file,
            indent=2,
            ensure_ascii=False,
            allow_nan=False
        )


def load_locked_configs():

    configs = {
        name: read_json(path)
        for name, path in CONFIG_PATHS.items()
    }

    require(
        configs["lightfm"]["experiment_id"] == "EXP020",
        "Unexpected LightFM configuration"
    )

    require(
        configs["hybrid"]["experiment_id"] == "HYB283",
        "Unexpected hybrid configuration"
    )

    require(
        configs["selection"]["selected_method"] == "Stage13",
        "Unexpected selected model"
    )

    require(
        configs["cold"]["mixed_strategy"] == "fallback_all",
        "Unexpected cold strategy"
    )

    for name in ("hybrid", "cold", "selection"):

        require(
            configs[name]["test_evaluated"] is False,
            f"Invalid selection protocol: {name}"
        )

    return configs


def load_catalog():

    clients = pd.read_csv(
        DATA / "clients_v3.csv"
    ).set_index(
        "client_id",
        verify_integrity=True
    )

    professionals = pd.read_csv(
        DATA / "professionals_v3.csv"
    ).set_index(
        "professional_id",
        verify_integrity=True
    )

    return clients, professionals


def load_development_data():

    split = read_json(
        EVAL / "split_report.json"
    )

    frames = []

    for name, expected_count in (
        ("train_interactions.csv", 5579),
        ("validation_interactions.csv", 1859)
    ):

        path = EVAL / name

        require(
            sha(path) == split["output_sha256"][name],
            f"Hash mismatch: {name}"
        )

        frame = pd.read_csv(path)

        require(
            len(frame) == expected_count,
            f"Unexpected size: {name}"
        )

        require(
            frame["weight"].gt(0).all(),
            "Non-positive interaction"
        )

        require(
            np.isfinite(frame["weight"]).all(),
            "Non-finite weight"
        )

        frame["interaction_date"] = pd.to_datetime(
            frame["interaction_date"],
            errors="raise"
        )

        frames.append(frame)

    train, validation = frames

    require(
        train.interaction_date.max()
        < validation.interaction_date.min(),
        "Temporal overlap"
    )

    development = pd.concat(
        frames,
        ignore_index=True
    ).sort_values(
        ["interaction_date", "interaction_id"]
    ).reset_index(drop=True)

    require(
        len(development) == 7438,
        "Unexpected development size"
    )

    require(
        development.interaction_id.is_unique,
        "Duplicate interaction IDs"
    )

    require(
        development.interaction_date.max()
        <= pd.Timestamp("2026-10-31"),
        "Unexpected training date"
    )

    return development


def aggregate_interactions(development):

    processed = development.groupby(
        ["client_id", "professional_id"],
        as_index=False
    ).agg(
        total_weight=("weight", "sum"),
        interaction_count=("interaction_id", "count"),
        interaction_types=(
            "interaction_type",
            lambda values: "|".join(
                sorted(set(values))
            )
        ),
        first_interaction_date=("interaction_date", "min"),
        last_interaction_date=("interaction_date", "max")
    )

    require(
        processed.interaction_count.sum()
        == len(development),
        "Interaction count mismatch"
    )

    require(
        np.isclose(
            processed.total_weight.sum(),
            development.weight.sum()
        ),
        "Weight conservation failed"
    )

    return processed


def main():

    if FINAL_EVAL.exists() or FINAL_MODELS.exists():

        raise FileExistsError(
            "Final output already exists"
        )

    configs = load_locked_configs()

    development = load_development_data()

    processed = aggregate_interactions(development)

    clients, professionals = load_catalog()

    require(
        set(processed.client_id).issubset(clients.index),
        "Unknown training client"
    )

    require(
        set(processed.professional_id).issubset(
            professionals.index
        ),
        "Unknown training professional"
    )

    FINAL_EVAL.mkdir(parents=True, exist_ok=False)

    FINAL_MODELS.mkdir(parents=True, exist_ok=False)

    # Lock the evaluation protocol before opening Test.

    protocol = {
        "stage": "15",
        "version": "V3",
        "selected_method": "Stage13",
        "training_split": "train_plus_validation",
        "evaluation_split": "test",
        "primary_metric": "general_ndcg_at_5",
        "search_radius_km": 15.0,
        "k_values": [3, 5],
        "random_repetitions": 10,
        "random_seed": 42,
        "bootstrap_repetitions": 2000,
        "bootstrap_unit": "client",
        "confidence_level": 0.95,
        "methods": [
            "Random",
            "Popularity",
            "Nearest",
            "LightFM_EXP020",
            "HYB283",
            "Stage13",
            "M1_Hybrid",
            "M2_Hybrid",
            "M3_Hybrid"
        ],
        "configurations": configs,
        "configuration_sha256": {
            name: sha(path)
            for name, path in CONFIG_PATHS.items()
        },
        "test_used_for_training": False,
        "test_used_for_selection": False
    }

    write_json(
        FINAL_EVAL / "locked_protocol.json",
        protocol
    )

    development.to_csv(
        FINAL_EVAL / "development_interactions.csv",
        index=False
    )

    processed.to_csv(
        FINAL_EVAL / "development_processed.csv",
        index=False
    )

    reports = {}

    for name, flags in VARIANTS.items():

        result = build_variant(
            processed,
            clients,
            professionals,
            *flags
        )

        folder = FINAL_MODELS / name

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

        write_json(
            folder / "mappings.json",
            result["mappings"]
        )

        mappings = result["mappings"]

        require(
            set(mappings["users"])
            == set(processed.client_id),
            "User mapping mismatch"
        )

        require(
            set(mappings["items"])
            == set(processed.professional_id),
            "Item mapping mismatch"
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
            "source_split": "train_plus_validation",
            "test_used_for_training": False,
            "artifact_sha256": {
                path.name: sha(path)
                for path in folder.iterdir()
                if path.is_file()
            }
        }

        write_json(
            folder / "feature_report.json",
            report
        )

        reports[name] = report

        print(
            name,
            report["interaction_shape"],
            report["user_feature_shape"],
            report["item_feature_shape"]
        )

    final_report = {
        "stage": "15.1",
        "development_events": len(development),
        "distinct_pairs": len(processed),
        "clients": int(processed.client_id.nunique()),
        "professionals": int(
            processed.professional_id.nunique()
        ),
        "total_weight": float(
            processed.total_weight.sum()
        ),
        "first_date": str(
            development.interaction_date.min().date()
        ),
        "last_date": str(
            development.interaction_date.max().date()
        ),
        "test_loaded": False,
        "test_used_for_training": False,
        "variants": reports,
        "artifact_sha256": {
            path.name: sha(path)
            for path in FINAL_EVAL.iterdir()
            if path.is_file()
        }
    }

    write_json(
        FINAL_EVAL / "preparation_report.json",
        final_report
    )

    print(json.dumps(final_report, indent=2))

    print("\nFinal data preparation completed.")


if __name__ == "__main__":
    main()

