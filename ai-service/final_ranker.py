
"""
HomeFix V3 - Stage 15
Final recommendation engines.
"""

import json
import pickle

import pandas as pd

from candidate_service import CandidateService

from hybrid_ranker import HybridRanker

from cold_start_ranker import ColdStartRanker

from feature_ranker import FeatureRanker

from prepare_final_data_v3 import (
    DATA,
    FINAL_EVAL,
    FINAL_MODELS,
    VARIANTS,
    read_json,
    require,
    sha
)


def load_final_artifacts(variant):

    require(
        variant in VARIANTS,
        "Unknown model variant"
    )

    folder = FINAL_MODELS / variant

    features = read_json(
        folder / "feature_report.json"
    )

    training = read_json(
        folder / "training_report.json"
    )

    for filename, digest in (
        features["artifact_sha256"].items()
    ):

        require(
            sha(folder / filename) == digest,
            f"Hash mismatch: {filename}"
        )

    require(
        sha(folder / "model.pkl")
        == training["model_sha256"],
        "Model integrity failure"
    )

    with (folder / "model.pkl").open("rb") as file:

        model = pickle.load(file)

    mappings = read_json(
        folder / "mappings.json"
    )

    require(
        training["source_split"]
        == "train_plus_validation",
        "Unexpected model source"
    )

    return model, mappings, features


def load_protocol():

    protocol = read_json(
        FINAL_EVAL / "locked_protocol.json"
    )

    require(
        protocol["selected_method"] == "Stage13",
        "Invalid selected method"
    )

    return protocol


class FinalFeatureRanker(FeatureRanker):

    def __init__(
        self,
        variant="M3",
        candidate_service=None
    ):

        self.variant = variant

        (
            self.model,
            self.mappings,
            self.feature_report
        ) = load_final_artifacts(variant)

        self.clients = pd.read_csv(
            DATA / "clients_v3.csv"
        ).set_index(
            "client_id",
            verify_integrity=True
        )

        self.professionals = pd.read_csv(
            DATA / "professionals_v3.csv"
        ).set_index(
            "professional_id",
            verify_integrity=True
        )

        self.service = (
            candidate_service
            if candidate_service is not None
            else CandidateService()
        )

        configs = load_protocol()["configurations"]

        self.config = configs["hybrid"]

        self.policy = configs["cold"]


def collaborative_mappings(mappings):

    users = mappings["users"]

    items = mappings["items"]

    return {
        "client_id_to_index": users,
        "professional_id_to_index": items,
        "index_to_client_id": {
            str(index): uid
            for uid, index in users.items()
        },
        "index_to_professional_id": {
            str(index): pid
            for pid, index in items.items()
        }
    }


def build_final_hybrid(candidate_service=None):

    model, mappings, _ = load_final_artifacts("M0")

    configs = load_protocol()["configurations"]

    return HybridRanker(
        candidate_service=candidate_service,
        model=model,
        mappings=collaborative_mappings(mappings),
        config=configs["hybrid"]
    )


class FinalRanker(ColdStartRanker):

    def __init__(self, candidate_service=None):

        model, mappings, _ = load_final_artifacts("M0")

        configs = load_protocol()["configurations"]

        super().__init__(
            candidate_service=candidate_service,
            model=model,
            mappings=collaborative_mappings(mappings),
            config=configs["hybrid"],
            policy=configs["cold"]
        )


def main():

    ranker = FinalRanker()

    for client in (
        "C0001",
        "NEW_FINAL_CLIENT"
    ):

        result = ranker.recommend(
            client_id=client,
            category_id="CAT001",
            latitude=36.8065,
            longitude=10.1815,
            search_radius_km=15.0,
            limit=5,
            as_of="2026-10-31"
        )

        print(f"\n========== {client} ==========")

        print(
            json.dumps(
                result,
                indent=2,
                ensure_ascii=False,
                allow_nan=False
            )
        )


if __name__ == "__main__":
    main()

