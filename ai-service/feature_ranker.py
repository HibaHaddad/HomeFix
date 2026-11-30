
import json
import pickle

import numpy as np
import pandas as pd

from scipy.sparse import vstack

from build_features_v3 import (
    BASE,
    DATA,
    OUT,
    sha,
    user_tokens,
    item_tokens,
    feature_row
)

from candidate_service import CandidateService

from cold_start_ranker import policy_scores


class FeatureRanker:

    def __init__(self, variant="M3"):

        self.variant = variant

        folder = OUT / variant

        self.feature_report = json.loads(
            (folder / "feature_report.json").read_text()
        )

        training = json.loads(
            (folder / "training_report.json").read_text()
        )

        for name, digest in (
            self.feature_report["artifact_sha256"].items()
        ):

            assert sha(folder / name) == digest

        assert sha(
            folder / "model.pkl"
        ) == training["model_sha256"]

        with (folder / "model.pkl").open("rb") as file:
            self.model = pickle.load(file)

        self.mappings = json.loads(
            (folder / "mappings.json").read_text()
        )

        self.clients = pd.read_csv(
            DATA / "clients_v3.csv"
        ).set_index("client_id")

        self.professionals = pd.read_csv(
            DATA / "professionals_v3.csv"
        ).set_index("professional_id")

        self.service = CandidateService()

        self.config = json.loads(
            (
                BASE
                / "evaluation/v3/stage12_final"
                / "locked_hybrid_config.json"
            ).read_text()
        )

        self.policy = json.loads(
            (
                BASE
                / "evaluation/v3/cold_start"
                / "cold_policy.json"
            ).read_text()
        )

    def user_vector(self, client_id, profile=None):

        known = client_id in self.mappings["users"]

        tokens = []

        if self.feature_report["use_user_features"]:

            if profile is None:

                if client_id in self.clients.index:
                    profile = self.clients.loc[client_id]

            if profile is not None:
                tokens = user_tokens(profile)

        return feature_row(
            client_id,
            tokens,
            self.mappings["user_features"],
            include_identity=known
        )

    def item_vector(self, professional_id, profile=None):

        known = (
            professional_id in self.mappings["items"]
        )

        tokens = []

        if self.feature_report["use_item_features"]:

            if profile is None:

                if professional_id in self.professionals.index:

                    profile = self.professionals.loc[
                        professional_id
                    ]

            if profile is not None:
                tokens = item_tokens(profile)

        return feature_row(
            professional_id,
            tokens,
            self.mappings["item_features"],
            include_identity=known
        )

    def predict_raw(
        self,
        client_id,
        candidates,
        client_profile=None
    ):

        raw = np.full(
            len(candidates),
            np.nan,
            dtype=float
        )

        if candidates.empty:
            return raw

        user = self.user_vector(
            client_id,
            client_profile
        )

        if user.nnz == 0:
            return raw

        rows = [
            self.item_vector(
                row["professional_id"],
                row
            )
            for _, row in candidates.iterrows()
        ]

        valid = [
            index
            for index, row in enumerate(rows)
            if row.nnz > 0
        ]

        if not valid:
            return raw

        items = vstack(
            [rows[i] for i in valid],
            format="csr"
        )

        scores = self.model.predict(
            0,
            np.arange(
                len(valid),
                dtype=np.int32
            ),
            user_features=user,
            item_features=items,
            num_threads=1
        )

        if not np.isfinite(scores).all():
            raise ValueError("Non-finite prediction")

        raw[valid] = scores

        return raw

    def score_candidates(
        self,
        candidates,
        client_id,
        client_profile=None
    ):

        scored = candidates.copy()

        if scored.empty:
            return scored

        raw = self.predict_raw(
            client_id,
            scored,
            client_profile
        )

        quality = (
            scored.avg_rating.to_numpy(dtype=float)
            / 5.0
        )

        ml, geo, final, personalized, mode = (
            policy_scores(
                raw,
                scored.distance_km.to_numpy(),
                quality,
                bool(np.isfinite(raw).any()),
                self.config,
                self.policy
            )
        )

        scored["raw_ml_score"] = raw

        scored["ml_score"] = ml

        scored["geo_score"] = geo

        scored["quality_score"] = quality

        scored["hybrid_score"] = final

        scored["personalized"] = personalized

        scored["ranking_mode"] = mode

        scored["known_client"] = (
            client_id in self.mappings["users"]
        )

        scored["known_professional"] = (
            scored.professional_id.isin(
                self.mappings["items"]
            )
        )

        return scored.sort_values(
            ["hybrid_score", "professional_id"],
            ascending=[False, True]
        ).reset_index(drop=True)

    def recommend(
        self,
        client_id,
        category_id,
        latitude,
        longitude,
        search_radius_km=15.0,
        limit=5,
        as_of=None,
        client_profile=None
    ):

        candidates, metadata = (
            self.service.get_candidates(
                client_id=client_id,
                category_id=category_id,
                latitude=latitude,
                longitude=longitude,
                search_radius_km=search_radius_km,
                limit=limit,
                as_of=as_of
            )
        )

        scored = self.score_candidates(
            candidates,
            client_id,
            client_profile
        ).head(limit)

        records = []

        for rank, (_, row) in enumerate(
            scored.iterrows(),
            start=1
        ):

            records.append({
                "rank": rank,
                "professional_id": row.professional_id,
                "name": row["name"],
                "category_id": row.category_id,
                "city": row.city,
                "distance_km": float(row.distance_km),
                "service_radius_km": float(
                    row.service_radius_km
                ),
                "avg_rating": float(row.avg_rating),
                "raw_ml_score": (
                    float(row.raw_ml_score)
                    if pd.notna(row.raw_ml_score)
                    else None
                ),
                "ml_score": float(row.ml_score),
                "geo_score": float(row.geo_score),
                "quality_score": float(row.quality_score),
                "hybrid_score": float(row.hybrid_score),
                "personalized": bool(row.personalized),
                "known_professional": bool(
                    row.known_professional
                )
            })

        metadata.update({
            "feature_model": self.variant,
            "known_client": (
                client_id in self.mappings["users"]
            ),
            "returned_count": len(records),
            "ranking_mode": (
                scored.ranking_mode.iloc[0]
                if len(scored)
                else "no_candidates"
            )
        })

        return {
            "metadata": metadata,
            "recommendations": records
        }


def main():

    ranker = FeatureRanker("M3")

    profile = {
        "city": "Tunis",
        "preferred_category_1": "CAT001",
        "preferred_category_2": "CAT002"
    }

    for client, client_profile in (
        ("C0001", None),
        ("NEW_FEATURE_CLIENT", profile),
        ("UNKNOWN_NO_PROFILE", None)
    ):

        result = ranker.recommend(
            client_id=client,
            category_id="CAT001",
            latitude=36.8065,
            longitude=10.1815,
            as_of="2026-11-22",
            client_profile=client_profile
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

