"""Prepare synthetic V3 data for PostgreSQL V4 seeding."""

from pathlib import Path
from collections import Counter
import hashlib
import json
import pandas as pd


BASE = Path(__file__).resolve().parent

SOURCE = BASE / "data" / "v3"
OUTPUT = BASE / "data" / "v4"
EVALUATION = BASE / "evaluation" / "v4"

SEED_VERSION = "homefix-v4-seed-001"

FILES = {
    "categories": "categories_v3.csv",
    "clients": "clients_v3.csv",
    "professionals": "professionals_v3.csv",
    "interactions": "interactions_v3.csv",
}


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def records(frame):
    return json.loads(
        frame.to_json(
            orient="records",
            force_ascii=False,
            double_precision=15,
        )
    )


def main():

    OUTPUT.mkdir(parents=True, exist_ok=True)
    EVALUATION.mkdir(parents=True, exist_ok=True)

    tables = {}

    for name, filename in FILES.items():

        path = SOURCE / filename

        require(
            path.is_file(),
            f"Missing source file: {path}",
        )

        tables[name] = pd.read_csv(path)

    categories = tables["categories"]
    clients = tables["clients"]
    professionals = tables["professionals"]
    interactions = tables["interactions"]

    # Validate expected source dataset.

    require(len(categories) == 8, "Unexpected category count")
    require(len(clients) == 500, "Unexpected client count")
    require(len(professionals) == 150, "Unexpected professional count")
    require(len(interactions) == 10000, "Unexpected interaction count")

    require(
        categories["category_id"].is_unique,
        "Duplicate category IDs",
    )

    require(
        clients["client_id"].is_unique,
        "Duplicate client IDs",
    )

    require(
        professionals["professional_id"].is_unique,
        "Duplicate professional IDs",
    )

    require(
        interactions["interaction_id"].is_unique,
        "Duplicate interaction IDs",
    )

    # Validate relationships.

    require(
        set(interactions["client_id"])
        <= set(clients["client_id"]),
        "Unknown interaction client",
    )

    require(
        set(interactions["professional_id"])
        <= set(professionals["professional_id"]),
        "Unknown interaction professional",
    )

    require(
        set(professionals["category_id"])
        <= set(categories["category_id"]),
        "Unknown professional category",
    )

    require(
        set(interactions["category_id"])
        <= set(categories["category_id"]),
        "Unknown interaction category",
    )

    professional_categories = professionals.set_index(
        "professional_id"
    )["category_id"]

    require(
        (
            interactions["professional_id"].map(
                professional_categories
            )
            == interactions["category_id"]
        ).all(),
        "Interaction category mismatch",
    )

    # Validate chronological consistency.

    clients["registered_date"] = pd.to_datetime(
        clients["registered_date"],
        errors="raise",
    )

    professionals["registered_date"] = pd.to_datetime(
        professionals["registered_date"],
        errors="raise",
    )

    interactions["interaction_date"] = pd.to_datetime(
        interactions["interaction_date"],
        errors="raise",
    )

    client_dates = clients.set_index(
        "client_id"
    )["registered_date"]

    professional_dates = professionals.set_index(
        "professional_id"
    )["registered_date"]

    require(
        (
            interactions["interaction_date"]
            >= interactions["client_id"].map(client_dates)
        ).all(),
        "Interaction before client registration",
    )

    require(
        (
            interactions["interaction_date"]
            >= interactions["professional_id"].map(
                professional_dates
            )
        ).all(),
        "Interaction before professional registration",
    )

    # Convert dates to ISO strings.

    clients["registered_date"] = (
        clients["registered_date"].dt.strftime("%Y-%m-%d")
    )

    professionals["registered_date"] = (
        professionals["registered_date"].dt.strftime("%Y-%m-%d")
    )

    interactions["interaction_date"] = (
        interactions["interaction_date"].dt.strftime("%Y-%m-%d")
    )

    interactions = interactions.sort_values(
        ["interaction_date", "interaction_id"]
    ).reset_index(drop=True)

    # Record provenance.

    source_hashes = {
        filename: sha256(SOURCE / filename)
        for filename in FILES.values()
    }

    payload = {
        "version": "V4",
        "seed_version": SEED_VERSION,
        "synthetic": True,
        "source_version": "V3",
        "source_sha256": source_hashes,
        "categories": records(categories),
        "clients": records(clients),
        "professionals": records(professionals),
        "interactions": records(interactions),
    }

    seed_path = OUTPUT / "seed_payload_v4.json"

    seed_path.write_text(
        json.dumps(
            payload,
            indent=2,
            ensure_ascii=False,
            allow_nan=False,
        ),
        encoding="utf-8",
    )

    interaction_counts = {
        str(key): int(value)
        for key, value in Counter(
            interactions["interaction_type"]
        ).items()
    }

    report = {
        "stage": "17.2",
        "version": "V4",
        "seed_version": SEED_VERSION,
        "status": "seed_payload_prepared",
        "synthetic": True,
        "source_version": "V3",
        "categories": len(categories),
        "clients": len(clients),
        "professionals": len(professionals),
        "interactions": len(interactions),
        "positive_interactions": int(
            (interactions["weight"] > 0).sum()
        ),
        "interaction_types": interaction_counts,
        "first_interaction_date": (
            interactions["interaction_date"].min()
        ),
        "last_interaction_date": (
            interactions["interaction_date"].max()
        ),
        "source_sha256": source_hashes,
        "payload_sha256": sha256(seed_path),
        "database_modified": False,
        "training_performed": False,
    }

    report_path = (
        EVALUATION / "seed_preparation_report.json"
    )

    report_path.write_text(
        json.dumps(
            report,
            indent=2,
            ensure_ascii=False,
            allow_nan=False,
        ),
        encoding="utf-8",
    )

    print(json.dumps(report, indent=2))

    print("\n=== CATEGORY RECORDS ===")

    print(categories.to_string(index=False))

    print("\n=== CLIENT SAMPLE ===")

    print(clients.head(2).to_string(index=False))

    print("\n=== PROFESSIONAL SAMPLE ===")

    print(professionals.head(2).to_string(index=False))

    print("\n=== INTERACTION SAMPLE ===")

    print(interactions.head(5).to_string(index=False))

    print("\nPayload:", seed_path)

    print("Report:", report_path)

    print("\nV4 SEED PAYLOAD PREPARED")


if __name__ == "__main__":
    main()
