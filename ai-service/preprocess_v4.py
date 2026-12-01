"""Preprocess PostgreSQL synthetic interactions for LightFM V4."""

from pathlib import Path
import hashlib
import json

import numpy as np
import pandas as pd


BASE = Path(__file__).resolve().parent
DATA = BASE / "data" / "v4"
EVAL = BASE / "evaluation" / "v4"

TRAIN_END = pd.Timestamp("2026-10-01", tz="UTC")
VALIDATION_END = pd.Timestamp("2026-11-01", tz="UTC")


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
            ensure_ascii=False,
            allow_nan=False,
        )


def write_csv(frame, path):
    frame.to_csv(path, index=False, mode="x")


def aggregate(frame):
    return (
        frame.groupby(
            ["client_id", "professional_id"],
            as_index=False,
        )
        .agg(
            total_weight=("weight", "sum"),
            interaction_count=("interaction_id", "count"),
            first_interaction_date=("interaction_date", "min"),
            last_interaction_date=("interaction_date", "max"),
        )
        .sort_values(
            ["client_id", "professional_id"]
        )
        .reset_index(drop=True)
    )


def describe(frame):
    return {
        "events": len(frame),
        "clients": int(frame["client_id"].nunique()),
        "professionals": int(
            frame["professional_id"].nunique()
        ),
        "unique_pairs": len(
            frame[
                ["client_id", "professional_id"]
            ].drop_duplicates()
        ),
        "total_weight": float(frame["weight"].sum()),
        "geolocated_events": int(
            frame["service_latitude"].notna().sum()
        ),
        "first_date": frame[
            "interaction_date"
        ].min().isoformat(),
        "last_date": frame[
            "interaction_date"
        ].max().isoformat(),
    }


def main():
    source = DATA / "postgresql_export_v4.json"

    extraction = read_json(
        EVAL / "extraction_report.json"
    )

    require(
        sha256(source) == extraction["export_sha256"],
        "PostgreSQL export modified",
    )

    payload = read_json(source)

    require(payload["version"] == "V4", "Wrong version")
    require(payload["synthetic"] is True, "Wrong provenance")
    require(payload["source"] == "PostgreSQL", "Wrong source")

    clients = pd.DataFrame(payload["clients"])
    professionals = pd.DataFrame(payload["professionals"])
    categories = pd.DataFrame(payload["categories"])
    events = pd.DataFrame(payload["interactions"])

    require(len(events) == 9481, "Unexpected event count")

    require(
        events["interaction_id"].is_unique,
        "Duplicate interaction IDs",
    )

    require(clients["id"].is_unique, "Duplicate clients")
    require(professionals["id"].is_unique, "Duplicate professionals")
    require(categories["id"].is_unique, "Duplicate categories")

    for column in [
        "client_id",
        "professional_id",
        "category_id",
    ]:
        require(
            pd.api.types.is_integer_dtype(events[column]),
            f"Invalid database IDs: {column}",
        )

    require(
        set(events["client_id"]) <= set(clients["id"]),
        "Unknown client",
    )

    require(
        set(events["professional_id"])
        <= set(professionals["id"]),
        "Unknown professional",
    )

    require(
        set(events["category_id"])
        <= set(categories["id"]),
        "Unknown category",
    )

    events["interaction_date"] = pd.to_datetime(
        events["interaction_date"],
        utc=True,
        errors="raise",
    )

    clients["createdAt"] = pd.to_datetime(
        clients["createdAt"],
        utc=True,
        errors="raise",
    )

    professionals["createdAt"] = pd.to_datetime(
        professionals["createdAt"],
        utc=True,
        errors="raise",
    )

    client_catalog = clients.set_index("id")
    pro_catalog = professionals.set_index("id")

    require(
        (
            events["interaction_date"]
            >= events["client_id"].map(
                client_catalog["createdAt"]
            )
        ).all(),
        "Event before client registration",
    )

    require(
        (
            events["interaction_date"]
            >= events["professional_id"].map(
                pro_catalog["createdAt"]
            )
        ).all(),
        "Event before professional registration",
    )

    require(
        (
            events["category_id"]
            == events["professional_id"].map(
                pro_catalog["categoryId"]
            )
        ).all(),
        "Category mismatch",
    )

    require(
        np.isfinite(events["weight"]).all(),
        "Non-finite weights",
    )

    require(
        (events["weight"] >= 0).all(),
        "Negative weights",
    )

    for row in events.itertuples(index=False):
        if row.interaction_type == "FAVORITE":
            expected = 1

        elif row.interaction_type == "REQUEST":
            expected = 2

        elif row.interaction_type == "COMPLETED":
            expected = 3

        elif row.interaction_type == "REVIEW":
            require(
                row.rating in (1, 2, 3, 4, 5),
                "Invalid review rating",
            )

            expected = (
                0 if row.rating <= 2
                else 1.5 if row.rating == 3
                else 3
            )

        else:
            raise ValueError("Unknown interaction type")

        require(
            row.weight == expected,
            "Interaction weight mismatch",
        )

    lat = events["service_latitude"]
    lon = events["service_longitude"]

    require(
        (lat.notna() == lon.notna()).all(),
        "Incomplete coordinates",
    )

    require(
        lat.dropna().between(-90, 90).all(),
        "Invalid latitude",
    )

    require(
        lon.dropna().between(-180, 180).all(),
        "Invalid longitude",
    )

    positive = events.loc[
        events["weight"] > 0
    ].copy()

    require(len(positive) == 9271, "Positive count mismatch")

    train = positive.loc[
        positive["interaction_date"] < TRAIN_END
    ].copy()

    validation = positive.loc[
        (positive["interaction_date"] >= TRAIN_END)
        & (
            positive["interaction_date"]
            < VALIDATION_END
        )
    ].copy()

    test = positive.loc[
        positive["interaction_date"] >= VALIDATION_END
    ].copy()

    require(
        len(train) + len(validation) + len(test)
        == len(positive),
        "Split count mismatch",
    )

    require(
        train["interaction_date"].max()
        < validation["interaction_date"].min(),
        "Train-validation temporal leakage",
    )

    require(
        validation["interaction_date"].max()
        < test["interaction_date"].min(),
        "Validation-test temporal leakage",
    )

    train_ids = set(train["interaction_id"])
    validation_ids = set(validation["interaction_id"])
    test_ids = set(test["interaction_id"])

    require(
        train_ids.isdisjoint(validation_ids)
        and train_ids.isdisjoint(test_ids)
        and validation_ids.isdisjoint(test_ids),
        "Overlapping events",
    )

    train_processed = aggregate(train)

    require(
        not train_processed.duplicated(
            ["client_id", "professional_id"]
        ).any(),
        "Duplicate aggregated pairs",
    )

    require(
        np.isclose(
            train_processed["total_weight"].sum(),
            train["weight"].sum(),
        ),
        "Aggregated weight mismatch",
    )

    files = {
        DATA / "clients_v4.csv": clients,
        DATA / "professionals_v4.csv": professionals,
        DATA / "categories_v4.csv": categories,
        DATA / "interactions_v4.csv": events,
        EVAL / "train_interactions.csv": train,
        EVAL / "validation_interactions.csv": validation,
        EVAL / "test_interactions.csv": test,
        EVAL / "train_processed.csv": train_processed,
    }

    report_path = EVAL / "preprocessing_report.json"

    for path in [*files, report_path]:
        require(
            not path.exists(),
            f"Refusing to overwrite: {path}",
        )

    for path, frame in files.items():
        write_csv(frame, path)

    report = {
        "stage": "17.3",
        "version": "V4",
        "status": "preprocessing_validated",
        "synthetic": True,
        "source": "PostgreSQL",
        "database_ids_used": True,
        "total_events": len(events),
        "positive_events": len(positive),
        "zero_weight_events": len(events) - len(positive),
        "train": describe(train),
        "validation": describe(validation),
        "test": describe(test),
        "train_aggregated_pairs": len(train_processed),
        "train_density": (
            len(train_processed)
            / (
                train["client_id"].nunique()
                * train["professional_id"].nunique()
            )
        ),
        "temporal_leakage_detected": False,
        "test_used_for_training": False,
        "output_sha256": {
            str(path.relative_to(BASE)): sha256(path)
            for path in files
        },
    }

    write_json(report_path, report)

    print(json.dumps(report, indent=2))

    print("\n=== TRAIN PROCESSED SAMPLE ===")
    print(train_processed.head(10).to_string(index=False))

    print("\nV4 PREPROCESSING COMPLETED")


if __name__ == "__main__":
    main()
